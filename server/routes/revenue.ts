import { Router } from 'express'
import { addDays, mondayOf } from '../../src/domain/dates.ts'
import { todayIso } from '../../src/domain/format.ts'
import { requireRole } from '../auth.ts'
import type { Db } from '../db.ts'

const DAYS = 28

// Chiffre d'affaires par jour d'événement (total hors TVA des commandes, en cours ou clôturées). MONTANTS : CEO seulement.
export function revenueByDay(db: Db, from: string, count: number): { date: string; events: number; amount: number }[] {
  const rows = db
    .prepare(
      `SELECT e.event_date AS date, COUNT(DISTINCT e.id) AS events, SUM(ROUND(l.quantity * p.unit_price_cents)) AS cents
       FROM events e JOIN quote_lines l ON l.event_id = e.id JOIN quote_line_prices p ON p.quote_line_id = l.id
       WHERE e.status IN ('commande','en_cours','cloture') AND e.event_date BETWEEN ? AND ? GROUP BY e.event_date`,
    )
    .all(from, addDays(from, count - 1)) as { date: string; events: number; cents: number }[]
  return Array.from({ length: count }, (_, i) => addDays(from, i)).map((date) => {
    const x = rows.find((d) => d.date === date)
    return { date, events: x?.events ?? 0, amount: (x?.cents ?? 0) / 100 }
  })
}

// 6.4 : détail sur quatre semaines, ouvert depuis le tableau de bord.
export function revenueRoutes(db: Db) {
  const r = Router()
  r.use(requireRole('admin_ceo'))
  r.get('/', (req, res) => {
    const today = todayIso()
    const asked = String(req.query.from)
    const from = mondayOf(/^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : addDays(today, -14))
    res.json({ from, to: addDays(from, DAYS - 1), today, previous: addDays(from, -DAYS), next: addDays(from, DAYS), days: revenueByDay(db, from, DAYS) })
  })
  return r
}
