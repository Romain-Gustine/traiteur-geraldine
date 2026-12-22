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
    expect(rows.length).toBeGreaterThanOrEqual(DEMO_ACCOUNTS.length) // comptes de démonstration + personnel fictif du seed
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
    expect(list.body.length).toBe((db.prepare('SELECT COUNT(*) AS n FROM events').get() as { n: number }).n)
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

// ---------- US4B : prix minimum, dérogations, validation de la commande ----------
describe('US4B : droits d’accès aux prix minimum et aux nouvelles routes', () => {
  let eventId: string
  let lineId: string
  beforeAll(async () => {
    const cookie = await loginAs(emailOf('commercial'))
    const events = (await call('GET', '/api/events', undefined, cookie)).body as any[]
    eventId = events.find((e) => e.status === 'devis').id
    lineId = ((await call('GET', `/api/events/${eventId}/lines`, undefined, cookie)).body as any[])[0].id
  })

  const forbiddenRoles = [
    ['rh_logistique', undefined],
    ['maitre_hotel', undefined],
    ['facturation', undefined],
    ['employe_terrain', 'chauffeur'],
    ['employe_terrain', 'cuisinier'],
    ['employe_terrain', 'serveur'],
    ['employe_terrain', 'flexi_job'],
  ] as const

  it.each(forbiddenRoles)('%s %s : 403 partout, aucun prix minimum dans les réponses', async (role, subtype) => {
    const cookie = await loginAs(emailOf(role, subtype))
    const attempts: [string, string, unknown?][] = [
      ['GET', '/api/pricing'],
      ['GET', '/api/pricing/history'],
      ['PUT', '/api/pricing/x', { salePrice: 10, minPrice: 5 }],
      ['GET', `/api/events/${eventId}/checks`],
      ['POST', `/api/events/${eventId}/validate`, {}],
      ['POST', `/api/events/lines/${lineId}/override-request`, {}],
      ['POST', `/api/events/lines/${lineId}/override`, { reason: 'test' }],
      ['POST', `/api/events/lines/${lineId}/override-revoke`, { reason: 'test' }],
    ]
    for (const [method, path, body] of attempts) {
      const r = await call(method, path, body ?? (method === 'GET' ? undefined : {}), cookie)
      expect(r.status, `${method} ${path}`).toBe(403)
      expect(r.raw, `${method} ${path}`).not.toMatch(/minPrice|min_price|derogation|override/i)
    }
    expect((await call('GET', '/api/products', undefined, cookie)).raw).not.toMatch(/minPrice|min_price/i)
  })

  it('sans connexion : 401 sur les nouvelles routes', async () => {
    for (const [m, p] of [['GET', '/api/pricing'], ['GET', `/api/events/${eventId}/checks`], ['POST', `/api/events/${eventId}/validate`], ['POST', `/api/events/lines/${lineId}/override`]]) {
      expect((await call(m, p, m === 'GET' ? undefined : {})).status, p).toBe(401)
    }
  })

  it('le commercial ne voit pas le catalogue de prix (404/403) et son catalogue ne contient pas le minimum', async () => {
    const cookie = await loginAs(emailOf('commercial'))
    expect((await call('GET', '/api/pricing', undefined, cookie)).status).toBe(403)
    expect((await call('PUT', '/api/pricing/x', { salePrice: 10, minPrice: 5 }, cookie)).status).toBe(403)
    expect((await call('GET', '/api/products', undefined, cookie)).raw).not.toMatch(/minPrice/)
  })

  it('responsable_cuisine : accède au catalogue de prix mais pas aux dossiers ni aux dérogations', async () => {
    const cookie = await loginAs(emailOf('responsable_cuisine'))
    const r = await call('GET', '/api/pricing', undefined, cookie)
    expect(r.status).toBe(200)
    expect(r.body[0]).toHaveProperty('minPrice')
    expect((await call('GET', `/api/events/${eventId}/lines`, undefined, cookie)).status).toBe(403)
    expect((await call('POST', `/api/events/lines/${lineId}/override`, { reason: 'x' }, cookie)).status).toBe(403)
  })
})

describe('US4B-1 : catalogue et prix', () => {
  it('modifie prix de vente et minimum, et alimente l’historique', async () => {
    const cookie = await loginAs(emailOf('responsable_cuisine'))
    const p = (await call('GET', '/api/pricing', undefined, cookie)).body.find((x: any) => x.name === 'Gratin dauphinois')
    const r = await call('PUT', `/api/pricing/${p.id}`, { salePrice: 3.4, minPrice: 2.7 }, cookie)
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ salePrice: 3.4, minPrice: 2.7 })
    const h = (await call('GET', '/api/pricing/history', undefined, cookie)).body as any[]
    expect(h.find((x) => x.product === 'Gratin dauphinois' && x.field === 'min_price')).toMatchObject({ oldValue: '2.5', newValue: '2.7', changedBy: 'Nadia Benali' })
  })

  it('admin_ceo peut aussi modifier ; un minimum supérieur au prix de vente est refusé (422) et rien n’est enregistré', async () => {
    const cookie = await loginAs(emailOf('admin_ceo'))
    const p = (await call('GET', '/api/pricing', undefined, cookie)).body.find((x: any) => x.name === 'Tarte aux fruits de saison')
    const bad = await call('PUT', `/api/pricing/${p.id}`, { salePrice: 4.2, minPrice: 5 }, cookie)
    expect(bad.status).toBe(422)
    expect(bad.body.error).toContain('ne peut pas dépasser le prix de vente')
    expect((await call('GET', '/api/pricing', undefined, cookie)).body.find((x: any) => x.id === p.id)).toMatchObject({ salePrice: 4.2, minPrice: 3.4 })
    expect((await call('PUT', `/api/pricing/${p.id}`, { salePrice: 'abc', minPrice: 1 }, cookie)).status).toBe(422)
    expect((await call('PUT', '/api/pricing/inconnu', { salePrice: 5, minPrice: 1 }, cookie)).status).toBe(404)
  })
})

describe('US4B-2 / US4B-3 : dérogation et validation de la commande', () => {
  let commercial: string
  let admin: string
  beforeAll(async () => {
    commercial = await loginAs(emailOf('commercial'))
    admin = await loginAs(emailOf('admin_ceo'))
  })

  let n = 0
  // Dossier au stade Devis avec une ligne « Buffet chaud du terroir » (minimum 22,50 €) au prix donné.
  async function devisWithLine(price: number, hours = true) {
    n += 1
    const client = (await call('POST', '/api/clients', { lastName: 'Us4b', firstName: `Test${n}`, email: `us4b.${n}@example.com` }, commercial)).body
    const e = (await call('POST', '/api/events', { clientId: client.id, eventDate: `2027-${String(3 + Math.floor(n / 28)).padStart(2, '0')}-${String(1 + (n % 28)).padStart(2, '0')}`, location: 'Rue Test 4', guestCount: 40, serviceType: 'buffet_chaud', ...(hours ? { startTime: '12:00', endTime: '16:00' } : {}) }, commercial)).body
    await call('POST', `/api/events/${e.id}/status`, { status: 'devis' }, commercial)
    const product = (await call('GET', '/api/pricing', undefined, admin)).body.find((p: any) => p.name === 'Buffet chaud du terroir')
    const line = (await call('POST', `/api/events/${e.id}/lines`, { productId: product.id, quantity: 40, unitPrice: price }, commercial)).body
    return { eventId: e.id as string, lineId: line.id as string }
  }

  it('signale immédiatement une ligne sous le minimum (statut + minimum renvoyés au commercial)', async () => {
    const { eventId } = await devisWithLine(20)
    const l = (await call('GET', `/api/events/${eventId}/lines`, undefined, commercial)).body[0]
    expect(l).toMatchObject({ unitPrice: 20, minPrice: 22.5, priceStatus: 'below_min', override: null })
  })

  it('bloque la validation (422) avec la liste des lignes concernées ; le statut reste Devis', async () => {
    const { eventId } = await devisWithLine(20)
    const r = await call('POST', `/api/events/${eventId}/validate`, {}, commercial)
    expect(r.status).toBe(422)
    expect(r.body.ok).toBe(false)
    const b = r.body.blockers.find((x: any) => x.check === 'prix_minimum')
    expect(b.details[0]).toContain('Buffet chaud du terroir')
    expect(b.details[0]).toContain('22,50')
    expect((await call('GET', `/api/events/${eventId}`, undefined, commercial)).body.status).toBe('devis')
  })

  it('bloque tant que les horaires manquent, et le dit en français', async () => {
    const { eventId } = await devisWithLine(25, false)
    const r = await call('POST', `/api/events/${eventId}/validate`, {}, commercial)
    expect(r.status).toBe(422)
    expect(r.body.blockers).toEqual([expect.objectContaining({ check: 'horaires', reason: expect.stringContaining('heure de début') })])
  })

  it('valide quand tout est conforme : le dossier passe directement à Commandé, avec historique ; une 2e validation est refusée', async () => {
    const { eventId } = await devisWithLine(25)
    const r = await call('POST', `/api/events/${eventId}/validate`, {}, commercial)
    expect(r.status).toBe(200)
    expect(r.body.status).toBe('commande')
    const h = (await call('GET', `/api/events/${eventId}/history`, undefined, commercial)).body as any[]
    expect(h.some((x) => x.field === 'status' && x.oldValue === 'devis' && x.newValue === 'commande')).toBe(true)
    expect((await call('POST', `/api/events/${eventId}/validate`, {}, commercial)).status).toBe(409)
  })

  it('le commercial demande une dérogation : la ligne passe « demandée », visible de l’admin, mais la validation reste bloquée', async () => {
    const { eventId, lineId } = await devisWithLine(20)
    expect((await call('POST', `/api/events/lines/${lineId}/override-request`, { kind: 'cadeau' }, commercial)).status).toBe(422) // motif obligatoire (6.3)
    const req = await call('POST', `/api/events/lines/${lineId}/override-request`, { kind: 'cadeau', reason: 'Cadeau pour dix ans de fidélité' }, commercial)
    expect(req.status).toBe(201)
    expect(req.body).toMatchObject({ priceStatus: 'requested', override: { status: 'demandee', requestedBy: 'Sophie Renard' } })
    expect((await call('POST', `/api/events/lines/${lineId}/override-request`, { kind: 'cadeau', reason: 'Encore' }, commercial)).status).toBe(409) // déjà demandée
    const seenByAdmin = (await call('GET', `/api/events/${eventId}/lines`, undefined, admin)).body[0]
    expect(seenByAdmin.priceStatus).toBe('requested')
    expect((await call('POST', `/api/events/${eventId}/validate`, {}, commercial)).status).toBe(422)
  })

  it('le commercial ne peut PAS accorder de dérogation (403) ; l’admin doit donner un motif (422)', async () => {
    const { lineId } = await devisWithLine(20)
    expect((await call('POST', `/api/events/lines/${lineId}/override`, { reason: 'Je me l’accorde' }, commercial)).status).toBe(403)
    const noReason = await call('POST', `/api/events/lines/${lineId}/override`, { reason: '   ' }, admin)
    expect(noReason.status).toBe(422)
    expect(noReason.body.error).toContain('motif')
  })

  it('l’admin accorde une dérogation tracée (qui, quand, motif, prix, minimum) et la validation passe', async () => {
    const { eventId, lineId } = await devisWithLine(20)
    await call('POST', `/api/events/lines/${lineId}/override-request`, { kind: 'client_particulier', reason: 'Gros volume' }, commercial)
    const r = await call('POST', `/api/events/lines/${lineId}/override`, { reason: 'Gros volume, client fidèle' }, admin)
    expect(r.status).toBe(200)
    expect(r.body.priceStatus).toBe('waived')
    expect(r.body.override).toMatchObject({ status: 'accordee', price: 20, minPriceAtDecision: 22.5, approvedBy: 'Marc Lambert', reason: 'Gros volume, client fidèle' })
    expect(r.body.override.approvedAt).toBeTruthy()
    expect(db.prepare("SELECT COUNT(*) AS n FROM price_overrides WHERE quote_line_id = ? AND status = 'accordee'").get(lineId)).toEqual({ n: 1 })
    const h = (await call('GET', `/api/events/${eventId}/history`, undefined, admin)).body as any[]
    expect(h.some((x) => x.field === 'derogation' && x.newValue.includes('accordée') && x.newValue.includes('Gros volume') && x.changedBy === 'Marc Lambert')).toBe(true)
    expect((await call('POST', `/api/events/${eventId}/validate`, {}, commercial)).status).toBe(200)
  })

  it('l’admin peut accorder sans demande préalable, mais pas pour une ligne conforme (409)', async () => {
    const ok = await devisWithLine(25)
    expect((await call('POST', `/api/events/lines/${ok.lineId}/override`, { reason: 'inutile' }, admin)).status).toBe(409)
    expect((await call('POST', `/api/events/lines/${ok.lineId}/override-request`, { kind: 'cadeau', reason: 'inutile' }, commercial)).status).toBe(409)
    const low = await devisWithLine(19)
    expect((await call('POST', `/api/events/lines/${low.lineId}/override`, { reason: 'Geste commercial' }, admin)).body.priceStatus).toBe('waived')
  })

  it('la dérogation tombe si le prix de la ligne change : la validation est de nouveau bloquée', async () => {
    const { eventId, lineId } = await devisWithLine(20)
    await call('POST', `/api/events/lines/${lineId}/override`, { reason: 'Test' }, admin)
    expect((await call('GET', `/api/events/${eventId}/checks`, undefined, commercial)).body.ok).toBe(true)
    await call('PUT', `/api/events/lines/${lineId}`, { quantity: 40, unitPrice: 19 }, commercial)
    const l = (await call('GET', `/api/events/${eventId}/lines`, undefined, commercial)).body[0]
    expect(l).toMatchObject({ priceStatus: 'below_min', override: null })
    expect((await call('POST', `/api/events/${eventId}/validate`, {}, commercial)).status).toBe(422)
    const h = (await call('GET', `/api/events/${eventId}/history`, undefined, commercial)).body as any[]
    expect(h.some((x) => x.field === 'derogation' && x.newValue.includes('tombée'))).toBe(true)
  })

  it('modifier la quantité sans toucher au prix ne fait pas tomber la dérogation', async () => {
    const { eventId, lineId } = await devisWithLine(20)
    await call('POST', `/api/events/lines/${lineId}/override`, { reason: 'Test' }, admin)
    await call('PUT', `/api/events/lines/${lineId}`, { quantity: 50, unitPrice: 20 }, commercial)
    expect((await call('GET', `/api/events/${eventId}/lines`, undefined, commercial)).body[0].priceStatus).toBe('waived')
  })

  it('6.3 : une hausse du prix minimum ne touche que les futurs devis, jamais une ligne déjà écrite', async () => {
    const { eventId } = await devisWithLine(23)
    const cuisine = await loginAs(emailOf('responsable_cuisine'))
    const product = (await call('GET', '/api/pricing', undefined, cuisine)).body.find((p: any) => p.name === 'Buffet chaud du terroir')
    await call('PUT', `/api/pricing/${product.id}`, { salePrice: 28, minPrice: 24 }, cuisine)
    expect((await call('GET', `/api/events/${eventId}/lines`, undefined, commercial)).body[0]).toMatchObject({ priceStatus: 'ok', minPrice: 22.5 })
    const next = await devisWithLine(23)
    expect((await call('GET', `/api/events/${next.eventId}/lines`, undefined, commercial)).body[0]).toMatchObject({ priceStatus: 'below_min', minPrice: 24 })
    await call('PUT', `/api/pricing/${product.id}`, { salePrice: 28, minPrice: 22.5 }, cuisine) // rétablit le minimum d'origine
  })

  it('bloque la validation d’un devis sans aucune ligne', async () => {
    const { eventId, lineId } = await devisWithLine(25)
    await call('DELETE', `/api/events/lines/${lineId}`, undefined, commercial)
    const r = await call('POST', `/api/events/${eventId}/validate`, {}, commercial)
    expect(r.status).toBe(422)
    expect(r.body.blockers).toEqual([expect.objectContaining({ check: 'devis_vide', reason: 'Le devis ne contient aucune ligne' })])
  })

  it('un changement de prix minimum ne rebloque ni un dossier Commandé, ni un devis déjà écrit', async () => {
    const ordered = await devisWithLine(23)
    expect((await call('POST', `/api/events/${ordered.eventId}/validate`, {}, commercial)).status).toBe(200)
    const pending = await devisWithLine(23)
    const cuisine = await loginAs(emailOf('responsable_cuisine'))
    const product = (await call('GET', '/api/pricing', undefined, cuisine)).body.find((p: any) => p.name === 'Buffet chaud du terroir')
    await call('PUT', `/api/pricing/${product.id}`, { salePrice: 28, minPrice: 25 }, cuisine)
    try {
      const o = (await call('GET', `/api/events/${ordered.eventId}/lines`, undefined, commercial)).body[0]
      expect(o.priceStatus).toBe('ok')
      expect((await call('GET', `/api/events/${ordered.eventId}`, undefined, commercial)).body.status).toBe('commande')
      expect((await call('GET', `/api/events/${ordered.eventId}/checks`, undefined, commercial)).body).toMatchObject({ ok: true, blockers: [] })
      expect((await call('POST', `/api/events/${ordered.eventId}/validate`, {}, commercial)).status).toBe(409)
      expect((await call('GET', `/api/events/${pending.eventId}/lines`, undefined, commercial)).body[0].priceStatus).toBe('ok')
      expect((await call('POST', `/api/events/${pending.eventId}/validate`, {}, commercial)).status).toBe(200)
    } finally {
      await call('PUT', `/api/pricing/${product.id}`, { salePrice: 28, minPrice: 22.5 }, cuisine)
    }
  })

  it('l’admin retire une dérogation accordée, motif obligatoire, tracé ; la validation est de nouveau bloquée', async () => {
    const { eventId, lineId } = await devisWithLine(20)
    await call('POST', `/api/events/lines/${lineId}/override`, { reason: 'Geste commercial' }, admin)
    expect((await call('POST', `/api/events/lines/${lineId}/override-revoke`, { reason: 'Je retire' }, commercial)).status).toBe(403)
    const noReason = await call('POST', `/api/events/lines/${lineId}/override-revoke`, { reason: ' ' }, admin)
    expect(noReason.status).toBe(422)
    expect(noReason.body.error).toContain('motif')
    const r = await call('POST', `/api/events/lines/${lineId}/override-revoke`, { reason: 'Client a renégocié' }, admin)
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ priceStatus: 'below_min', override: null })
    expect((await call('POST', `/api/events/${eventId}/validate`, {}, commercial)).status).toBe(422)
    const h = (await call('GET', `/api/events/${eventId}/history`, undefined, admin)).body as any[]
    expect(h.some((x) => x.field === 'derogation' && x.newValue.includes('retirée par Marc Lambert') && x.newValue.includes('Client a renégocié'))).toBe(true)
    expect((await call('POST', `/api/events/lines/${lineId}/override-revoke`, { reason: 'Encore' }, admin)).status).toBe(409) // plus rien à retirer
  })

  it('seed : le dossier de démo en Devis contient une ligne sous le minimum et refuse la validation', async () => {
    const events = (await call('GET', '/api/events', undefined, commercial)).body as any[]
    const demo = events.find((e) => e.status === 'devis' && e.client.company === 'Declercq Logistics')
    const lines = (await call('GET', `/api/events/${demo.id}/lines`, undefined, commercial)).body as any[]
    expect(lines.map((l) => l.priceStatus).sort()).toEqual(['below_min', 'ok', 'waived'])
    expect((await call('POST', `/api/events/${demo.id}/validate`, {}, commercial)).status).toBe(422)
  })
})

describe('front local (proxy Vite)', () => {
  it('accepte l’origine du front de développement, même si l’en-tête Host diffère', async () => {
    const res = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Host: 'localhost:5173' }, body: JSON.stringify({ email: emailOf('commercial'), password: DEMO_PASSWORD }) })
    expect(res.status).toBe(200)
  })
})

describe('V2 : montants réservés au CEO', () => {
  it.each(DEMO_ACCOUNTS.filter((a) => a.role !== 'admin_ceo').map((a) => [a.fieldSubtype ?? a.role, a.email]))('%s ne reçoit ni chiffre d’affaires, ni dérogations, ni réglages', async (_label, email) => {
    const cookie = await loginAs(email)
    for (const path of ['/api/revenue', '/api/overrides', '/api/settings', '/api/dashboard']) {
      const r = await call('GET', path, undefined, cookie)
      expect(r.status, path).toBe(403)
      expect(Object.keys(r.body), path).toEqual(['error'])
    }
  })
})
