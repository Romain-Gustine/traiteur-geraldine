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
  return { db, call, loginAs, emailOf, close: () => void server.close() }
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
] as const
