import { Router } from 'express'
import type { NextFunction, Request, Response } from 'express'
import { addDays } from '../../src/domain/dates.ts'
import { todayIso } from '../../src/domain/format.ts'
import { requireRole } from '../auth.ts'
import type { Db } from '../db.ts'
import { nowIso } from '../db.ts'
import { KITCHEN_DAYS, kitchenDays } from '../ops.ts'

// 6.1 : plats à préparer à la cuisine centrale, pour aujourd'hui et les jours suivants. AUCUN événement, aucun lieu, aucun prix
// dans la réponse. Un flexi-job n'y accède que s'il est planifié en cuisine.
export function kitchenRoutes(db: Db) {
  const r = Router()
  r.use(requireRole('admin_ceo', 'responsable_cuisine', 'responsable_evenementiel', 'employe_terrain'))
  r.use((req: Request, res: Response, next: NextFunction) => {
    const u = req.user!
    if (u.role !== 'employe_terrain' || u.fieldSubtype === 'cuisinier') return next()
    const planned = db.prepare("SELECT 1 FROM work_shifts WHERE user_id = ? AND place = 'cuisine' AND day BETWEEN ? AND ?").get(u.id, todayIso(), addDays(todayIso(), KITCHEN_DAYS - 1))
    if (u.fieldSubtype === 'flexi_job' && planned) return next()
    res.status(403).json({ error: 'Cet écran est réservé à la cuisine.' })
  })
  r.get('/', (req, res) => {
    const today = todayIso()
    const days = kitchenDays(db, today)
    const field = req.user!.role === 'employe_terrain'
    const shifts = field ? (db.prepare('SELECT day, start_time, end_time FROM work_shifts WHERE user_id = ? AND day BETWEEN ? AND ? ORDER BY day').all(req.user!.id, today, addDays(today, KITCHEN_DAYS - 1)) as { day: string; start_time: string; end_time: string }[]) : []
    res.json({
      today, now: nowIso(),
      days: days.map((d) => ({ day: d.day, dishes: d.dishes, capacity: field ? null : d.capacity, shift: shifts.filter((s) => s.day === d.day).map((s) => ({ start: s.start_time, end: s.end_time }))[0] ?? null })),
    })
  })
  return r
}
