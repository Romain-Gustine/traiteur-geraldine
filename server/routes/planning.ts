import { Router } from 'express'
import { ASSIGN_ROLES, type AssignRole } from '../../src/domain/assignments.ts'
import { todayIso } from '../../src/domain/format.ts'
import { isPlanningRange, rangeBounds } from '../../src/domain/planning.ts'
import { requireRole } from '../auth.ts'
import type { Db } from '../db.ts'
import { titleOf, type EventRow } from '../eventData.ts'
import { checklistsOf } from '../ops.ts'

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

  // 5 : « Ma tournée du jour » du chauffeur : livraisons dans l'ordre horaire, avec ce qu'il faut charger. Aucun montant.
  r.get('/tour', (req, res) => {
    if (req.user!.fieldSubtype !== 'chauffeur') return void res.status(403).json({ error: 'La tournée est réservée aux chauffeurs.' })
    const day = todayIso()
    const rows = db
      .prepare("SELECT e.* FROM assignments a JOIN events e ON e.id = a.event_id WHERE a.user_id = ? AND e.status IN ('commande','en_cours') AND e.event_date = ? ORDER BY e.start_time")
      .all(req.user!.id, day) as EventRow[]
    res.json({
      day,
      stops: rows.map((e) => {
        const list = checklistsOf(db, e, req.user!)[0]
        // Modifications pas encore lues : elles restent sur l'étape tant que la notification n'est pas ouverte.
        const unread = db.prepare("SELECT id, body FROM notifications WHERE user_id = ? AND event_id = ? AND kind = 'modification' AND read_at IS NULL ORDER BY created_at").all(req.user!.id, e.id) as { id: string; body: string }[]
        const vehicles = db.prepare('SELECT v.name, v.plate FROM assignments a JOIN vehicles v ON v.id = a.vehicle_id WHERE a.event_id = ? ORDER BY v.name').all(e.id) as { name: string; plate: string }[]
        return { eventId: e.id, reference: e.reference, title: titleOf(db, e), startTime: e.start_time, location: e.location, contact: e.onsite_contact, notes: e.notes, vehicles, items: list.items, canCheck: list.canCheck, changes: unread.flatMap((n) => n.body.split('\n')), changeIds: unread.map((n) => n.id) }
      }),
    })
  })

  return r
}
