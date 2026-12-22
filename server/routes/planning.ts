import { Router } from 'express'
import { ASSIGN_ROLES, type AssignRole } from '../../src/domain/assignments.ts'
import { todayIso } from '../../src/domain/format.ts'
import { isPlanningRange, rangeBounds } from '../../src/domain/planning.ts'
import { requireRole } from '../auth.ts'
import type { Db } from '../db.ts'
import { clientLabel, titleOf, type EventRow } from '../eventData.ts'
import { checklistsOf, cookedLabels, departureOf } from '../ops.ts'
import { defaultHours, SHIFT_PLACE_LABELS, type ShiftPlace } from '../../src/domain/shifts.ts'
import { departureWarning } from '../../src/domain/checklists.ts'
import { loadSettings } from '../settings.ts'

// US5 et 6.2 : « Mon planning », avec les heures de la personne. UNIQUEMENT les affectations de la personne connectée (employé de terrain ou maître d'hôtel).
// Aucune donnée financière : la requête ne touche ni les prix ni les montants.
export function planningRoutes(db: Db) {
  const r = Router()
  r.use(requireRole('employe_terrain', 'maitre_hotel'))
  const vehiclesOf = db.prepare('SELECT v.name, v.plate FROM assignments a JOIN vehicles v ON v.id = a.vehicle_id WHERE a.event_id = ? ORDER BY v.name')

  r.get('/', (req, res) => {
    // 6.1 : un cuisinier n'a aucun événement dans son planning. Ses heures sont sur « Plats à préparer ».
    if (req.user!.fieldSubtype === 'cuisinier') return void res.status(403).json({ error: 'Votre planning est celui de la cuisine : ouvrez « Plats à préparer ».' })
    const range = isPlanningRange(req.query.range) ? req.query.range : 'today'
    const { from, to } = rangeBounds(range, todayIso())
    const rows = db
      .prepare(
        `SELECT a.role_on_event, a.start_time AS my_start, a.end_time AS my_end, e.* FROM assignments a JOIN events e ON e.id = a.event_id
         WHERE a.user_id = ? AND e.status IN ('commande','en_cours') AND e.event_date BETWEEN ? AND ?
         ORDER BY e.event_date, e.start_time`,
      )
      .all(req.user!.id, from, to) as (EventRow & { role_on_event: AssignRole; my_start: string | null; my_end: string | null })[]
    const lead = loadSettings(db).departure_lead_minutes
    const hoursOf = (e: (typeof rows)[number]) => (e.my_start && e.my_end ? { start: e.my_start, end: e.my_end } : defaultHours(e.role_on_event, e.start_time!, e.end_time!, lead))
    const shifts = db.prepare('SELECT id, day, start_time, end_time, place FROM work_shifts WHERE user_id = ? AND day BETWEEN ? AND ? ORDER BY day').all(req.user!.id, from, to) as { id: string; day: string; start_time: string; end_time: string; place: ShiftPlace }[]
    res.json({
      range,
      from,
      to,
      // Jours sans événement (dépôt, renfort en cuisine) : lieu de travail et heures.
      shifts: shifts.map((s) => ({ id: s.id, day: s.day, start: s.start_time, end: s.end_time, place: s.place, placeLabel: SHIFT_PLACE_LABELS[s.place] })),
      items: rows.map((e) => ({
        eventId: e.id,
        reference: e.reference,
        title: titleOf(db, e),
        status: e.status,
        eventDate: e.event_date,
        startTime: e.start_time,
        endTime: e.end_time,
        hours: hoursOf(e),
        location: e.location,
        role: ASSIGN_ROLES.includes(e.role_on_event) ? e.role_on_event : null,
        // « Véhicule éventuel » : montré aux chauffeurs seulement.
        vehicles: e.role_on_event === 'chauffeur' ? (vehiclesOf.all(e.id) as { name: string; plate: string }[]) : [],
      })),
    })
  })

  // 6.6 : « Ma tournée du jour » : toutes les livraisons du chauffeur dans l'ordre (quoi, où, contact, itinéraire). Ni couverts, ni
  // quantités de plats, ni détails de l'événement : un mariage est pour lui une livraison, réceptionnée par le maître d'hôtel.
  r.get('/tour', (req, res) => {
    const u = req.user!
    const driver = u.fieldSubtype === 'chauffeur' || (u.fieldSubtype === 'flexi_job' && db.prepare("SELECT 1 FROM assignments WHERE user_id = ? AND role_on_event = 'chauffeur'").get(u.id))
    if (!driver) return void res.status(403).json({ error: 'La tournée est réservée aux chauffeurs.' })
    const day = todayIso()
    const rows = db
      .prepare("SELECT e.* FROM assignments a JOIN events e ON e.id = a.event_id WHERE a.user_id = ? AND a.role_on_event = 'chauffeur' AND e.status IN ('commande','en_cours') AND e.event_date = ? ORDER BY e.start_time")
      .all(u.id, day) as EventRow[]
    res.json({
      day,
      stops: rows.map((e) => {
        const lists = checklistsOf(db, e, u)
        const c = clientLabel(db, e.client_id)
        const receiver = db.prepare("SELECT u.first_name || ' ' || u.last_name AS n FROM assignments a JOIN users u ON u.id = a.user_id WHERE a.event_id = ? AND a.role_on_event = 'maitre_hotel'").get(e.id) as { n: string } | undefined
        return {
          eventId: e.id, reference: e.reference, title: `Livraison chez ${c?.company ?? c?.lastName ?? 'le client'}`, departure: departureOf(db, e.start_time), arrival: e.start_time, location: e.location,
          contact: e.onsite_contact, receiver: receiver?.n ?? null, notes: e.notes, departedAt: e.departed_at, warning: e.departed_at ? null : departureWarning(lists),
          vehicles: vehiclesOf.all(e.id) as { name: string; plate: string }[], dishes: cookedLabels(db, e.id),
          material: lists.find((l) => l.id === 'materiel')!.items.map(({ label, quantity, unit }) => ({ label, quantity, unit })),
        }
      }),
    })
  })

  return r
}
