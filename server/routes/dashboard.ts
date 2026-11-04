import { Router } from 'express'
import { isFullyCovered } from '../../src/domain/assignments.ts'
import { addDays, daysBetween, mondayOf, weekDays } from '../../src/domain/dates.ts'
import { todayIso } from '../../src/domain/format.ts'
import { NOT_APPLICABLE, staffIndicator, stockIndicator, vehicleIndicator, weekKpis, type Indicator } from '../../src/domain/indicators.ts'
import { requireRole } from '../auth.ts'
import type { Db } from '../db.ts'
import { clientLabel, coverageForEvent, titleOf, toInvoiceCount, type EventRow } from '../eventData.ts'
import { feasibilityFor } from '../feasibility.ts'

// US10 : tableau de bord de la semaine (lundi → dimanche), réservé à admin_ceo. Aucun montant n'y figure.
export function dashboardRoutes(db: Db) {
  const r = Router()
  r.use(requireRole('admin_ceo'))

  const count = (sql: string) => (db.prepare(sql).get() as { n: number }).n

  r.get('/', (req, res) => {
    const today = todayIso()
    const monday = mondayOf(/^\d{4}-\d{2}-\d{2}$/.test(String(req.query.week)) ? String(req.query.week) : today)
    const days = weekDays(monday)
    const rows = db
      .prepare("SELECT * FROM events WHERE status IN ('devis','commande','en_cours','cloture') AND event_date BETWEEN ? AND ? ORDER BY event_date, start_time")
      .all(days[0], days[6]) as EventRow[]

    const events = rows.map((e) => {
      const daysBefore = daysBetween(today, e.event_date!)
      const running = e.status === 'commande' || e.status === 'en_cours'
      const coverage = coverageForEvent(db, e)
      let personnel: Indicator
      let vehicules: Indicator
      let stock: Indicator
      if (running) {
        personnel = staffIndicator(coverage, daysBefore)
        vehicules = vehicleIndicator(coverage, daysBefore)
        const shortages = (feasibilityFor(db, e)?.shortages ?? []).filter((s) => s.resource === 'article').map((s) => s.message)
        stock = stockIndicator(shortages)
      } else {
        const why = e.status === 'devis' ? 'Pas encore commandé' : 'Événement terminé'
        personnel = vehicules = stock = NOT_APPLICABLE(why)
      }
      const c = clientLabel(db, e.client_id)
      return {
        id: e.id, reference: e.reference, status: e.status, title: titleOf(db, e), eventDate: e.event_date, startTime: e.start_time, endTime: e.end_time,
        location: e.location, client: c ? (c.company ?? c.lastName) : null, guestCount: e.guest_count,
        indicators: { personnel, vehicules, stock },
        staffed: running && isFullyCovered(coverage),
      }
    })

    const k = weekKpis(events)
    res.json({
      weekStart: days[0],
      weekEnd: days[6],
      previousWeek: addDays(days[0], -7),
      nextWeek: addDays(days[0], 7),
      kpis: {
        events: k.events,
        guests: k.guests,
        staffedPct: k.staffedPct,
        quotesPending: count("SELECT COUNT(*) AS n FROM events WHERE status = 'devis'"),
        overridesPending: count("SELECT COUNT(*) AS n FROM price_overrides WHERE status = 'demandee'"),
        changesPending: count("SELECT COUNT(*) AS n FROM change_requests WHERE status = 'en_attente'"),
        toInvoice: toInvoiceCount(db),
      },
      days: days.map((date) => ({ date, events: events.filter((e) => e.eventDate === date) })),
    })
  })

  return r
}
