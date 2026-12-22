import { Router } from 'express'
import { checkSettings } from '../../src/domain/settings.ts'
import { requireRole } from '../auth.ts'
import type { Db } from '../db.ts'
import { loadSettings, saveSettings } from '../settings.ts'

// 6.3 et 6.7 : délais réglables, réservés au CEO.
export function settingsRoutes(db: Db) {
  const r = Router()
  r.use(requireRole('admin_ceo'))
  r.get('/', (_req, res) => void res.json(loadSettings(db)))
  r.put('/', (req, res) => {
    const check = checkSettings(req.body ?? {})
    if (!check.ok) return void res.status(422).json({ error: check.reason })
    saveSettings(db, check.values, req.user!.id)
    res.json(loadSettings(db))
  })
  return r
}
