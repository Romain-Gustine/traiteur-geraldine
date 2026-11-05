import { Router } from 'express'
import type { Db } from '../db.ts'
import { COOKIE_NAME, createSession, sessionCookieOptions, destroySession, readCookie, verifyPassword } from '../auth.ts'

// Anti-force brute simple : 5 échecs pour un même e-mail = blocage d'une minute (en mémoire).
const failures = new Map<string, { count: number; until: number }>()
const MAX_FAILS = 5
const LOCK_MS = 60_000

export function authRoutes(db: Db) {
  const r = Router()

  r.post('/login', (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
    const password = typeof req.body?.password === 'string' ? req.body.password : ''
    if (!email || !password) return void res.status(400).json({ error: 'Saisissez votre adresse e-mail et votre mot de passe.' })

    const f = failures.get(email)
    if (f && f.until > Date.now()) return void res.status(429).json({ error: 'Trop d’essais. Patientez une minute avant de réessayer.' })

    const user = db.prepare('SELECT id, password_hash FROM users WHERE email = ?').get(email) as { id: string; password_hash: string } | undefined
    // On compare toujours un hachage, pour ne pas révéler si l'e-mail existe.
    const ok = verifyPassword(password, user?.password_hash ?? '$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidi')
    if (!user || !ok) {
      const count = (f?.count ?? 0) + 1
      failures.set(email, { count, until: count >= MAX_FAILS ? Date.now() + LOCK_MS : 0 })
      return void res.status(401).json({ error: 'E-mail ou mot de passe incorrect. Vérifiez votre saisie ou demandez à l’administrateur de réinitialiser votre accès.' })
    }
    failures.delete(email)

    const { token, maxAgeMs } = createSession(db, user.id)
    res.cookie(COOKIE_NAME, token, sessionCookieOptions(maxAgeMs))
    res.json(loadProfile(db, user.id))
  })

  r.post('/logout', (req, res) => {
    const token = readCookie(req, COOKIE_NAME)
    if (token) destroySession(db, token)
    res.clearCookie(COOKIE_NAME, { path: '/' })
    res.json({ ok: true })
  })

  r.get('/me', (req, res) => {
    if (!req.user) return void res.status(401).json({ error: 'Connexion requise.' })
    res.json(profileOf(req.user))
  })

  return r
}

export type Profile = { id: string; firstName: string; lastName: string; role: string; fieldSubtype: string | null }
const profileOf = (u: Profile): Profile => ({ id: u.id, firstName: u.firstName, lastName: u.lastName, role: u.role, fieldSubtype: u.fieldSubtype })

export function loadProfile(db: Db, id: string): Profile {
  const u = db.prepare('SELECT id, first_name, last_name, role, field_subtype FROM users WHERE id = ?').get(id) as {
    id: string; first_name: string; last_name: string; role: string; field_subtype: string | null
  }
  return { id: u.id, firstName: u.first_name, lastName: u.last_name, role: u.role, fieldSubtype: u.field_subtype }
}
