// Authentification maison : mots de passe hachés (bcrypt), session par cookie httpOnly.
// Les droits d'accès (ex-RLS) sont appliqués ici, route par route, côté serveur.

import bcrypt from 'bcryptjs'
import { createHash, randomBytes } from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'
import type { Role } from '../src/domain/roles.ts'
import type { Db } from './db.ts'
import { nowIso } from './db.ts'

export const COOKIE_NAME = 'sid'
// Déploiement : derrière le HTTPS de l'hébergeur, le cookie de session n'est envoyé qu'en connexion sécurisée.
export const sessionCookieOptions = (maxAgeMs: number) =>
  ({ httpOnly: true, sameSite: 'lax', path: '/', maxAge: maxAgeMs, secure: process.env.NODE_ENV === 'production' }) as const
const SESSION_HOURS = 8

export type SessionUser = {
  id: string
  email: string
  firstName: string
  lastName: string
  role: Role
  fieldSubtype: string | null
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: SessionUser
  }
}

// Rôles qui gèrent dossiers et devis (US12) et rôles habilités à voir prix et montants.
export const MANAGERS: readonly Role[] = ['admin_ceo', 'commercial']
export const FINANCE: readonly Role[] = ['admin_ceo', 'commercial', 'facturation']
// US7 / US3 : affectations et validation des absences.
export const HR: readonly Role[] = ['admin_ceo', 'rh_logistique']
// US8 : montants des factures.
export const BILLING: readonly Role[] = ['admin_ceo', 'facturation']
// US9 : production et achats.
export const KITCHEN: readonly Role[] = ['admin_ceo', 'responsable_cuisine']
// Tous les rôles internes (lecture de la fiche simplifiée, notifications…).
export const ALL_ROLES: readonly Role[] = ['admin_ceo', 'commercial', 'rh_logistique', 'responsable_cuisine', 'maitre_hotel', 'employe_terrain', 'facturation', 'responsable_evenementiel']
// 6.3 : suivi des événements (propositions, contrôles, notes), sans aucun montant.
export const FOLLOWERS: readonly Role[] = ['admin_ceo', 'responsable_evenementiel', 'responsable_cuisine']
// US4B-1 : seuls ces rôles voient et modifient les prix minimum du catalogue.
export const PRICE_EDITORS: readonly Role[] = ['admin_ceo', 'responsable_cuisine']

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

export const verifyPassword = (plain: string, hash: string) => bcrypt.compareSync(plain, hash)

export function createSession(db: Db, userId: string): { token: string; maxAgeMs: number } {
  const token = randomBytes(32).toString('hex')
  const maxAgeMs = SESSION_HOURS * 3600 * 1000
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?,?,?,?)').run(
    hashToken(token), userId, new Date(Date.now() + maxAgeMs).toISOString(), nowIso(),
  )
  return { token, maxAgeMs }
}

export const destroySession = (db: Db, token: string) => db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token))

export function readCookie(req: Request, name: string): string | undefined {
  const raw = req.headers.cookie
  if (!raw) return undefined
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k === name) return decodeURIComponent(v.join('='))
  }
  return undefined
}

// Charge l'utilisateur de la session (si valide) dans req.user.
export const loadUser = (db: Db) => (req: Request, _res: Response, next: NextFunction) => {
  const token = readCookie(req, COOKIE_NAME)
  if (token) {
    const row = db
      .prepare(
        `SELECT u.id, u.email, u.first_name, u.last_name, u.role, u.field_subtype, s.expires_at
         FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`,
      )
      .get(hashToken(token)) as { id: string; email: string; first_name: string; last_name: string; role: Role; field_subtype: string | null; expires_at: string } | undefined
    if (row && row.expires_at > nowIso()) {
      req.user = { id: row.id, email: row.email, firstName: row.first_name, lastName: row.last_name, role: row.role, fieldSubtype: row.field_subtype }
    }
  }
  next()
}

// 401 si non connecté ; 403 si le rôle n'est pas autorisé.
export const requireRole = (...roles: readonly Role[]) => (req: Request, res: Response, next: NextFunction) => {
  if (!req.user) return void res.status(401).json({ error: 'Connexion requise.' })
  if (!roles.includes(req.user.role)) return void res.status(403).json({ error: 'Votre rôle n’a pas accès à cette information.' })
  next()
}

// Protection CSRF simple : une requête qui modifie des données doit venir de la même origine, ou du front local
// (en développement, Vite sur le port 5173 relaie /api vers cette API et change l'en-tête Host).
const FRONT_PORT = process.env.FRONT_PORT ?? '5173' // instance de test : un autre port
const FRONT_ORIGINS = [`http://localhost:${FRONT_PORT}`, `http://127.0.0.1:${FRONT_PORT}`]
export function sameOriginOnly(req: Request, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
  const origin = req.headers.origin
  if (origin && !FRONT_ORIGINS.includes(origin) && new URL(origin).host !== req.headers.host) {
    return void res.status(403).json({ error: 'Origine non autorisée.' })
  }
  next()
}
