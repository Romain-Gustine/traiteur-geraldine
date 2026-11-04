import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../src/features/auth/demoData.ts'
import { createApp } from './app.ts'
import { openDb, type Db } from './db.ts'
import { seed } from './seed.ts'

let db: Db
let server: Server
let base = ''

beforeAll(async () => {
  db = openDb(':memory:').db
  seed(db, { bcryptRounds: 4 })
  server = createApp(db).listen(0, '127.0.0.1')
  await new Promise((r) => server.once('listening', r))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterAll(() => void server.close())

type Res = { status: number; body: any; raw: string; setCookie: string | null }
async function call(method: string, path: string, body?: unknown, cookie?: string): Promise<Res> {
  const res = await fetch(base + path, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const raw = await res.text()
  let parsed: unknown = null
  try { parsed = JSON.parse(raw) } catch { /* corps non JSON */ }
  return { status: res.status, body: parsed, raw, setCookie: res.headers.get('set-cookie') }
}

const emailOf = (role: string, subtype?: string) => DEMO_ACCOUNTS.find((a) => a.role === role && (!subtype || a.fieldSubtype === subtype))!.email
async function loginAs(email: string): Promise<string> {
  const r = await call('POST', '/api/auth/login', { email, password: DEMO_PASSWORD })
  expect(r.status).toBe(200)
  return r.setCookie!.split(';')[0]
}

describe('authentification', () => {
  it('refuse un mauvais mot de passe (401) avec un message qui explique quoi faire', async () => {
    const r = await call('POST', '/api/auth/login', { email: emailOf('commercial'), password: 'faux' })
    expect(r.status).toBe(401)
    expect(r.body.error).toContain('incorrect')
  })
  it('le cookie de session est httpOnly et ne contient pas le mot de passe', async () => {
    const r = await call('POST', '/api/auth/login', { email: emailOf('commercial'), password: DEMO_PASSWORD })
    expect(r.setCookie).toMatch(/HttpOnly/i)
    expect(r.setCookie).toMatch(/SameSite=Lax/i)
    expect(r.raw).not.toContain('password')
  })
  it('les mots de passe sont hachés en base (bcrypt)', () => {
    const rows = db.prepare('SELECT password_hash FROM users').all() as { password_hash: string }[]
    expect(rows.length).toBe(DEMO_ACCOUNTS.length)
    for (const r of rows) {
      expect(r.password_hash).toMatch(/^\$2[aby]\$/)
      expect(r.password_hash).not.toContain(DEMO_PASSWORD)
    }
  })
  it('la déconnexion invalide la session côté serveur', async () => {
    const cookie = await loginAs(emailOf('commercial'))
    expect((await call('GET', '/api/auth/me', undefined, cookie)).status).toBe(200)
    await call('POST', '/api/auth/logout', {}, cookie)
    expect((await call('GET', '/api/auth/me', undefined, cookie)).status).toBe(401)
  })
  it('refuse l’accès sans connexion (401)', async () => {
    for (const path of ['/api/events', '/api/clients', '/api/products']) expect((await call('GET', path)).status).toBe(401)
  })
})

describe('droits d’accès : un rôle terrain ne reçoit ni dossiers ni prix', () => {
  const fieldRoles = [
    ['chauffeur', 'employe_terrain'],
    ['cuisinier', 'employe_terrain'],
    ['serveur', 'employe_terrain'],
    ['flexi_job', 'employe_terrain'],
  ] as const

  it.each(fieldRoles)('employé terrain (%s) : 403 sur dossiers, clients, lignes et historique', async (subtype, role) => {
    const cookie = await loginAs(emailOf(role, subtype))
    const eventId = (db.prepare('SELECT id FROM events LIMIT 1').get() as { id: string }).id
    for (const path of ['/api/events', `/api/events/${eventId}`, `/api/events/${eventId}/lines`, `/api/events/${eventId}/history`, '/api/clients']) {
      const r = await call('GET', path, undefined, cookie)
      expect(r.status, path).toBe(403)
      expect(r.raw, path).not.toMatch(/EV-\d{4}-/)
    }
  })

  it('employé terrain : le catalogue ne contient aucun champ de prix', async () => {
    const cookie = await loginAs(emailOf('employe_terrain', 'chauffeur'))
    const r = await call('GET', '/api/products', undefined, cookie)
    expect(r.status).toBe(200)
    expect(r.body.length).toBeGreaterThan(10)
    expect(r.raw).not.toMatch(/price|Price|prix/)
  })

  it.each(['rh_logistique', 'responsable_cuisine', 'maitre_hotel'])('%s : pas de dossiers et pas de prix', async (role) => {
    const cookie = await loginAs(emailOf(role))
    expect((await call('GET', '/api/events', undefined, cookie)).status).toBe(403)
    expect((await call('GET', '/api/products', undefined, cookie)).raw).not.toMatch(/salePrice/)
  })

  it('facturation : voit les prix du catalogue mais pas encore les dossiers (Phase 1)', async () => {
    const cookie = await loginAs(emailOf('facturation'))
    expect((await call('GET', '/api/products', undefined, cookie)).raw).toMatch(/salePrice/)
    expect((await call('GET', '/api/events', undefined, cookie)).status).toBe(403)
  })

  it('un rôle terrain ne peut ni créer ni modifier (403)', async () => {
    const cookie = await loginAs(emailOf('employe_terrain', 'serveur'))
    expect((await call('POST', '/api/events', { guestCount: 10 }, cookie)).status).toBe(403)
    expect((await call('POST', '/api/clients', { lastName: 'X', firstName: 'Y' }, cookie)).status).toBe(403)
  })
})

describe('commercial et administrateur', () => {
  it.each(['commercial', 'admin_ceo'])('%s : accès aux dossiers, au devis et aux prix', async (role) => {
    const cookie = await loginAs(emailOf(role))
    const list = await call('GET', '/api/events', undefined, cookie)
    expect(list.status).toBe(200)
    expect(list.body.length).toBe(8)
    const devis = list.body.find((e: any) => e.status === 'devis')
    const lines = await call('GET', `/api/events/${devis.id}/lines`, undefined, cookie)
    expect(lines.body.length).toBeGreaterThan(0)
    expect(lines.body[0].unitPrice).toBeGreaterThan(0)
    expect((await call('GET', '/api/products', undefined, cookie)).raw).toMatch(/salePrice/)
  })
})

describe('référence, brouillon, devis et historique (US12)', () => {
  let cookie: string
  beforeAll(async () => { cookie = await loginAs(emailOf('commercial')) })

  it('crée un brouillon vide, avec une référence EV-AAAA-NNNN attribuée par le serveur', async () => {
    const a = await call('POST', '/api/events', {}, cookie)
    const b = await call('POST', '/api/events', {}, cookie)
    expect(a.status).toBe(201)
    expect(a.body.reference).toMatch(/^EV-\d{4}-\d{4}$/)
    expect(a.body.status).toBe('demande')
    expect(b.body.reference).not.toBe(a.body.reference)
    expect(Number(b.body.reference.slice(-4))).toBe(Number(a.body.reference.slice(-4)) + 1)
  })

  it('ignore une référence imposée par le navigateur', async () => {
    const r = await call('POST', '/api/events', { reference: 'EV-1999-0001' }, cookie)
    expect(r.body.reference).not.toBe('EV-1999-0001')
  })

  it('refuse le passage au devis d’un brouillon incomplet (422) en listant les champs manquants', async () => {
    const e = (await call('POST', '/api/events', { guestCount: 30 }, cookie)).body
    const r = await call('POST', `/api/events/${e.id}/status`, { status: 'devis' }, cookie)
    expect(r.status).toBe(422)
    expect(r.body.error).toContain('Client')
    expect((await call('GET', `/api/events/${e.id}`, undefined, cookie)).body.status).toBe('demande')
  })

  it('accepte le passage au devis quand tout est complet, puis les lignes de devis et l’historique', async () => {
    const client = (await call('POST', '/api/clients', { lastName: 'Test', firstName: 'Api', email: 'api.test@example.com' }, cookie)).body
    const e = (await call('POST', '/api/events', { clientId: client.id, eventDate: '2026-12-01', location: 'Rue Test 1', guestCount: 20, serviceType: 'buffet_froid' }, cookie)).body
    expect((await call('POST', `/api/events/${e.id}/lines`, { productId: 'x', quantity: 1, unitPrice: 1 }, cookie)).status).toBe(409) // pas encore au stade devis
    expect((await call('POST', `/api/events/${e.id}/status`, { status: 'devis' }, cookie)).status).toBe(200)

    const product = (await call('GET', '/api/products', undefined, cookie)).body[0]
    const added = await call('POST', `/api/events/${e.id}/lines`, { productId: product.id, quantity: 20, unitPrice: 12.5 }, cookie)
    expect(added.status).toBe(201)
    expect(added.body.unitPrice).toBe(12.5)
    expect((await call('POST', `/api/events/${e.id}/lines`, { productId: product.id, quantity: 0, unitPrice: 5 }, cookie)).status).toBe(422)
    expect((await call('PUT', `/api/events/lines/${added.body.id}`, { quantity: 25, unitPrice: 11 }, cookie)).status).toBe(200)

    const history = (await call('GET', `/api/events/${e.id}/history`, undefined, cookie)).body as any[]
    expect(history.some((h) => h.field === 'status' && h.oldValue === 'demande' && h.newValue === 'devis')).toBe(true)
    expect(history.some((h) => h.field === 'unit_price' && h.oldValue === '12.5' && h.newValue === '11')).toBe(true)
    expect(history.some((h) => h.field === 'quantity' && h.oldValue === '20' && h.newValue === '25')).toBe(true)
    expect(history[0].changedBy).toBe('Sophie Renard')
  })

  it('journalise chaque champ modifié d’un dossier', async () => {
    const e = (await call('POST', '/api/events', { location: 'Ancienne adresse' }, cookie)).body
    await call('PUT', `/api/events/${e.id}`, { location: 'Nouvelle adresse', guestCount: 40 }, cookie)
    const h = (await call('GET', `/api/events/${e.id}/history`, undefined, cookie)).body as any[]
    expect(h.find((x) => x.field === 'location')).toMatchObject({ oldValue: 'Ancienne adresse', newValue: 'Nouvelle adresse' })
    expect(h.find((x) => x.field === 'guest_count')).toMatchObject({ oldValue: null, newValue: '40' })
  })

  it('valide les entrées (date, nombre de personnes, type) et refuse un doublon d’e-mail client', async () => {
    expect((await call('POST', '/api/events', { eventDate: '31/12/2026' }, cookie)).status).toBe(422)
    expect((await call('POST', '/api/events', { guestCount: -3 }, cookie)).status).toBe(422)
    expect((await call('POST', '/api/events', { serviceType: 'pizza' }, cookie)).status).toBe(422)
    expect((await call('POST', '/api/clients', { lastName: 'Bis', firstName: 'Doublon', email: 'api.test@example.com' }, cookie)).status).toBe(409)
  })

  it('refuse une requête venant d’une autre origine (protection CSRF)', async () => {
    const res = await fetch(base + '/api/events', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://site-malveillant.example', Cookie: cookie }, body: '{}' })
    expect(res.status).toBe(403)
  })
})

describe('front local (proxy Vite)', () => {
  it('accepte l’origine du front de développement, même si l’en-tête Host diffère', async () => {
    const res = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Host: 'localhost:5173' }, body: JSON.stringify({ email: emailOf('commercial'), password: DEMO_PASSWORD }) })
    expect(res.status).toBe(200)
  })
})
