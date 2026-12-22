// Outils de test d'API partagés : base en mémoire remplie avec le seed, serveur sur un port libre, connexion par rôle.
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect } from 'vitest'
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../src/features/auth/demoData.ts'
import { createApp } from './app.ts'
import { openDb, type Db } from './db.ts'
import { seed } from './seed.ts'

export type Res = { status: number; body: any; raw: string; setCookie: string | null }

export type TestApi = {
  db: Db
  call: (method: string, path: string, body?: unknown, cookie?: string) => Promise<Res>
  loginAs: (email: string) => Promise<string>
  emailOf: (role: string, subtype?: string) => string
  bytes: (path: string, cookie: string) => Promise<Uint8Array>
  upload: (path: string, body: Uint8Array, type: string, cookie: string) => Promise<Res>
  close: () => void
}

export async function startTestApi(): Promise<TestApi> {
  const db = openDb(':memory:').db
  seed(db, { bcryptRounds: 4 })
  const server: Server = createApp(db).listen(0, '127.0.0.1')
  await new Promise((r) => server.once('listening', r))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  async function call(method: string, path: string, body?: unknown, cookie?: string): Promise<Res> {
    const res = await fetch(base + path, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    const raw = await res.text()
    let parsed: unknown = null
    try { parsed = JSON.parse(raw) } catch { /* corps non JSON (CSV, par exemple) */ }
    return { status: res.status, body: parsed, raw, setCookie: res.headers.get('set-cookie') }
  }
  const emailOf = (role: string, subtype?: string) => DEMO_ACCOUNTS.find((a) => a.role === role && (!subtype || a.fieldSubtype === subtype))!.email
  async function loginAs(email: string): Promise<string> {
    const r = await call('POST', '/api/auth/login', { email, password: DEMO_PASSWORD })
    expect(r.status).toBe(200)
    return r.setCookie!.split(';')[0]
  }
  const bytes = async (path: string, cookie: string) => new Uint8Array(await (await fetch(base + path, { headers: { Cookie: cookie } })).arrayBuffer())
  const upload = async (path: string, body: Uint8Array, type: string, cookie: string): Promise<Res> => {
    const res = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': type, Cookie: cookie }, body: body as BodyInit })
    const raw = await res.text()
    let parsed: unknown = null
    try { parsed = JSON.parse(raw) } catch { /* page d'erreur sans JSON */ }
    return { status: res.status, body: parsed, raw, setCookie: null }
  }
  return { db, call, loginAs, emailOf, bytes, upload, close: () => void server.close() }
}

// Rôles de démonstration, pour les tests « chaque rôle ».
export const ALL_ROLES = [
  ['admin_ceo', undefined],
  ['commercial', undefined],
  ['rh_logistique', undefined],
  ['responsable_cuisine', undefined],
  ['maitre_hotel', undefined],
  ['employe_terrain', 'chauffeur'],
  ['facturation', undefined],
  ['responsable_evenementiel', undefined],
] as const

// Crée par l'API un dossier prêt-à-l'emploi au statut Commandé (devis d'une ligne conforme au prix minimum).
export async function createOrderedEvent(t: TestApi, date: string, opts: { start?: string; end?: string; guests?: number; price?: number; productName?: string; withNeeds?: boolean } = {}): Promise<string> {
  const commercial = await t.loginAs(t.emailOf('commercial'))
  const client = t.db.prepare('SELECT id FROM clients LIMIT 1').get() as { id: string }
  const guests = opts.guests ?? 20
  const e = (await t.call('POST', '/api/events', { clientId: client.id, eventDate: date, startTime: opts.start ?? '12:00', endTime: opts.end ?? '16:00', location: 'Rue Test 9, 1000 Bruxelles', guestCount: guests, serviceType: 'buffet_froid' }, commercial)).body
  await t.call('POST', `/api/events/${e.id}/status`, { status: 'devis' }, commercial)
  const p = (await t.call('GET', '/api/products', undefined, commercial)).body.find((x: any) => x.name === (opts.productName ?? 'Buffet froid classique'))
  await t.call('POST', `/api/events/${e.id}/lines`, { productId: p.id, quantity: guests, unitPrice: opts.price ?? 24 }, commercial)
  // Par défaut, aucun besoin en ressources : ces dossiers servent à tester autre chose que la faisabilité.
  if (!opts.withNeeds) await t.call('PUT', `/api/events/${e.id}/needs`, { needs: { serveur: 0, chauffeur: 0, vehicule: 0 } }, commercial)
  const v = await t.call('POST', `/api/events/${e.id}/validate`, {}, commercial)
  expect(v.status, JSON.stringify(v.body)).toBe(200)
  return e.id as string
}
