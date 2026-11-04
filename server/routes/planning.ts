import { Router } from 'express'
import { ASSIGN_ROLES, type AssignRole } from '../../src/domain/assignments.ts'
import { todayIso } from '../../src/domain/format.ts'
import { isPlanningRange, rangeBounds } from '../../src/domain/planning.ts'
import { requireRole } from '../auth.ts'
import type { Db } from '../db.ts'
import { titleOf, type EventRow } from '../eventData.ts'

// US5 : « Mon planning ». UNIQUEMENT les affectations de la personne connectée (employé de terrain ou maître d'hôtel).
// Aucune donnée financière : la requête ne touche ni les prix ni les montants.
export function planningRoutes(db: Db) {
  const r = Router()
  r.use(requireRole('employe_terrain', 'maitre_hotel'))

  r.get('/', (req, res) => {
    const range = isPlanningRange(req.query.range) ? req.query.range : 'today'
    const { from, to } = rangeBounds(range, todayIso())
    const rows = db
      .prepare(
        `SELECT a.role_on_event, e.* FROM assignments a JOIN events e ON e.id = a.event_id
         WHERE a.user_id = ? AND e.status IN ('commande','en_cours') AND e.event_date BETWEEN ? AND ?
         ORDER BY e.event_date, e.start_time`,
      )
      .all(req.user!.id, from, to) as (EventRow & { role_on_event: AssignRole })[]
    const vehiclesOf = db.prepare('SELECT v.name, v.plate FROM assignments a JOIN vehicles v ON v.id = a.vehicle_id WHERE a.event_id = ? ORDER BY v.name')
    res.json({
      range,
      from,
      to,
      items: rows.map((e) => ({
        eventId: e.id,
        reference: e.reference,
        title: titleOf(db, e),
        status: e.status,
        eventDate: e.event_date,
        startTime: e.start_time,
        endTime: e.end_time,
        location: e.location,
        role: ASSIGN_ROLES.includes(e.role_on_event) ? e.role_on_event : null,
        // « Véhicule éventuel » : montré aux chauffeurs seulement.
        vehicles: e.role_on_event === 'chauffeur' ? (vehiclesOf.all(e.id) as { name: string; plate: string }[]) : [],
      })),
    })
  })

  return r
}
