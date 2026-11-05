// Changement de rôle en un clic (projet entièrement fictif : fonctionnalité permanente, sans condition d'environnement).
// Ce n'est PAS une simulation côté navigateur : le serveur ouvre une vraie session du compte choisi (nouveau cookie),
// donc chaque route de l'API applique exactement les droits de ce rôle (requireRole).

import { Router } from 'express'
import { DEMO_ACCOUNTS } from '../../src/features/auth/demoData.ts'
import { ALL_ROLES, COOKIE_NAME, createSession, destroySession, sessionCookieOptions, readCookie, requireRole } from '../auth.ts'
import type { Db } from '../db.ts'
import { loadProfile } from './auth.ts'

export function sessionRoutes(db: Db) {
  const r = Router()

  // Comptes proposés dans le menu « Changer de rôle » : un compte par profil de démonstration, dans l'ordre de la démo.
  r.get('/accounts', requireRole(...ALL_ROLES), (_req, res) => {
    const rows = db.prepare('SELECT id, email FROM users').all() as { id: string; email: string }[]
    const idByEmail = new Map(rows.map((u) => [u.email, u.id]))
    res.json(
      DEMO_ACCOUNTS.filter((a) => idByEmail.has(a.email)).map((a) => ({
        id: idByEmail.get(a.email)!, firstName: a.firstName, role: a.role, fieldSubtype: a.fieldSubtype ?? null,
      })),
    )
  })

  // Remplace la session courante par une session du compte choisi. Seuls les comptes existants sont acceptés.
  r.post('/switch', requireRole(...ALL_ROLES), (req, res) => {
    const userId = typeof req.body?.userId === 'string' ? req.body.userId : ''
    const exists = userId && db.prepare('SELECT 1 FROM users WHERE id = ?').get(userId)
    if (!exists) return void res.status(404).json({ error: 'Ce compte n’existe pas. Choisissez un compte dans la liste.' })

    const old = readCookie(req, COOKIE_NAME)
    if (old) destroySession(db, old)
    const { token, maxAgeMs } = createSession(db, userId)
    res.cookie(COOKIE_NAME, token, sessionCookieOptions(maxAgeMs))
    res.json(loadProfile(db, userId))
  })

  return r
}
