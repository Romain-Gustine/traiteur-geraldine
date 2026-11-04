import { Router } from 'express'
import { ASSIGN_ROLES, eligibleRoles, findConflicts, isFullyCovered, type AssignRole, type Conflict, type OtherBooking } from '../../src/domain/assignments.ts'
import { addDays, mondayOf, weekDays, type Interval } from '../../src/domain/dates.ts'
import type { FieldSubtype, Role } from '../../src/domain/roles.ts'
import { todayIso } from '../../src/domain/format.ts'
import { HR, requireRole } from '../auth.ts'
import type { Db } from '../db.ts'
import { newId, nowIso } from '../db.ts'
import { assignmentsOf, coverageForEvent, getEvent, slotOf, titleOf, type EventRow } from '../eventData.ts'
import { loadNeeds } from '../feasibility.ts'
import { audit } from '../repo.ts'
import { notify } from '../notify.ts'

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)

// US7 : affecter personnel et véhicules UNE seule fois. Réservé à rh_logistique et admin_ceo ; aucune donnée financière.
export function assignmentRoutes(db: Db) {
  const r = Router()
  r.use(requireRole(...HR))

  const ASSIGNABLE = ['commande', 'en_cours']

  // Autres affectations qui peuvent chevaucher (dossiers Commandé ou En cours, autres que celui-ci).
  const bookings = (excludeEventId: string, from: string, to: string) => {
    const rows = db
      .prepare(
        `SELECT a.user_id, a.vehicle_id, e.id AS event_id, e.reference, e.event_date, e.start_time, e.end_time, e.service_type, e.client_id
         FROM assignments a JOIN events e ON e.id = a.event_id
         WHERE e.id <> ? AND e.status IN ('commande','en_cours') AND e.event_date BETWEEN ? AND ?`,
      )
      .all(excludeEventId, from, to) as (Pick<EventRow, 'reference' | 'event_date' | 'start_time' | 'end_time' | 'service_type' | 'client_id'> & { user_id: string | null; vehicle_id: string | null })[]
    const byUser = new Map<string, OtherBooking[]>()
    const byVehicle = new Map<string, OtherBooking[]>()
    for (const b of rows) {
      const slot = slotOf(b)!
      const entry = { reference: b.reference, slot, label: titleOf(db, b) }
      if (b.user_id) byUser.set(b.user_id, [...(byUser.get(b.user_id) ?? []), entry])
      if (b.vehicle_id) byVehicle.set(b.vehicle_id, [...(byVehicle.get(b.vehicle_id) ?? []), entry])
    }
    return { byUser, byVehicle }
  }

  type AbsRow = { user_id: string; start_date: string; end_date: string; type: string }
  const validatedRanges = (from: string, to: string) =>
    db.prepare("SELECT user_id, start_date, end_date, type FROM absences WHERE status = 'validee' AND end_date >= ? AND start_date <= ?").all(from, to) as AbsRow[]

  type Person = { id: string; first_name: string; last_name: string; role: Role; field_subtype: FieldSubtype | null }
  const people = () =>
    db.prepare("SELECT id, first_name, last_name, role, field_subtype FROM users WHERE role IN ('employe_terrain','maitre_hotel') ORDER BY last_name, first_name").all() as Person[]

  // Conflits d'une personne pour l'événement e (jamais cachés : renvoyés à l'écran avec leur motif).
  function personConflicts(slot: Interval, p: Person, ctx: { byUser: Map<string, OtherBooking[]>; ranges: AbsRow[] }): Conflict[] {
    const mine = ctx.ranges.filter((a) => a.user_id === p.id)
    return findConflicts({
      slot,
      others: ctx.byUser.get(p.id) ?? [],
      absences: mine.filter((a) => a.type !== 'disponibilite').map((a) => ({ startDate: a.start_date, endDate: a.end_date, type: a.type })),
      availabilities: mine.filter((a) => a.type === 'disponibilite').map((a) => ({ startDate: a.start_date, endDate: a.end_date, type: a.type })),
      requiresAvailability: p.field_subtype === 'flexi_job',
    })
  }

  const brief = (e: EventRow) => ({
    id: e.id, reference: e.reference, status: e.status, title: titleOf(db, e), eventDate: e.event_date, startTime: e.start_time, endTime: e.end_time,
    location: e.location, guestCount: e.guest_count,
  })

  // Dossiers à pourvoir : Commandé ou En cours, du plus proche au plus lointain.
  r.get('/events', (_req, res) => {
    const rows = db.prepare("SELECT * FROM events WHERE status IN ('commande','en_cours') AND event_date >= ? ORDER BY event_date, start_time").all(addDays(todayIso(), -1)) as EventRow[]
    res.json(rows.map((e) => {
      const coverage = coverageForEvent(db, e)
      return { ...brief(e), coverage, complete: isFullyCovered(coverage) }
    }))
  })

  r.get('/events/:id', (req, res) => {
    const e = getEvent(db, req.params.id)
    if (!e || !ASSIGNABLE.includes(e.status)) return void res.status(404).json({ error: 'Dossier introuvable, ou pas encore commandé.' })
    const slot = slotOf(e)!
    const ctx = { ...bookings(e.id, addDays(e.event_date!, -1), addDays(e.event_date!, 1)), ranges: validatedRanges(addDays(e.event_date!, -1), addDays(e.event_date!, 1)) }
    const assigned = assignmentsOf(db, e.id)
    const taken = new Set(assigned.map((a) => a.userId))
    const candidates = people().map((p) => ({
      id: p.id, name: `${p.first_name} ${p.last_name}`, role: p.role, fieldSubtype: p.field_subtype,
      roles: eligibleRoles({ role: p.role, fieldSubtype: p.field_subtype }), alreadyAssigned: taken.has(p.id), conflicts: personConflicts(slot, p, ctx),
    }))
    const takenVehicles = new Set(assigned.map((a) => a.vehicleId))
    const vehicles = (db.prepare('SELECT id, name, plate, kind FROM vehicles ORDER BY name').all() as { id: string; name: string; plate: string; kind: string }[]).map((v) => ({
      ...v, alreadyAssigned: takenVehicles.has(v.id),
      conflicts: findConflicts({ slot, others: ctx.byVehicle.get(v.id) ?? [] }),
    }))
    // US7-4 : absences validées de la date, visibles pendant l'affectation.
    const names = new Map(people().map((p) => [p.id, `${p.first_name} ${p.last_name}`]))
    const absences = ctx.ranges
      .filter((a) => a.type !== 'disponibilite' && a.start_date <= e.event_date! && a.end_date >= e.event_date! && names.has(a.user_id))
      .map((a) => ({ userId: a.user_id, name: names.get(a.user_id)!, type: a.type, startDate: a.start_date, endDate: a.end_date }))
    res.json({ event: { ...brief(e), notes: e.notes }, needs: loadNeeds(db, e).needs, coverage: coverageForEvent(db, e), assigned, candidates, vehicles, absences })
  })

  // Affecter une personne ou un véhicule. Un conflit bloque (409 avec la liste), sauf forçage par admin_ceo avec motif tracé.
  r.post('/events/:id', (req, res) => {
    const e = getEvent(db, req.params.id)
    if (!e || !ASSIGNABLE.includes(e.status)) return void res.status(404).json({ error: 'Dossier introuvable, ou pas encore commandé.' })
    const userId = str(req.body?.userId)
    const vehicleId = str(req.body?.vehicleId)
    if (!userId && !vehicleId) return void res.status(422).json({ error: 'Choisissez une personne ou un véhicule à affecter.' })
    if (userId && vehicleId) return void res.status(422).json({ error: 'Affectez la personne et le véhicule séparément.' })
    const slot = slotOf(e)!
    const ctx = { ...bookings(e.id, addDays(e.event_date!, -1), addDays(e.event_date!, 1)), ranges: validatedRanges(addDays(e.event_date!, -1), addDays(e.event_date!, 1)) }

    let role: AssignRole | null = null
    let conflicts: Conflict[] = []
    let label = ''
    if (userId) {
      const p = people().find((x) => x.id === userId)
      if (!p) return void res.status(422).json({ error: 'Cette personne ne peut pas être affectée à un événement.' })
      const roles = eligibleRoles({ role: p.role, fieldSubtype: p.field_subtype })
      const asked = str(req.body?.roleOnEvent) as AssignRole | null
      role = roles.length === 1 ? roles[0] : asked && roles.includes(asked) ? asked : null
      if (!role) return void res.status(422).json({ error: 'Indiquez le poste à tenir (serveur, cuisinier ou chauffeur) pour ce flexi-job.' })
      if (!ASSIGN_ROLES.includes(role)) return void res.status(422).json({ error: 'Poste inconnu.' })
      if (db.prepare('SELECT 1 FROM assignments WHERE event_id = ? AND user_id = ?').get(e.id, userId)) return void res.status(409).json({ error: 'Cette personne est déjà affectée à cet événement.' })
      conflicts = personConflicts(slot, p, ctx)
      label = `${p.first_name} ${p.last_name}`
    } else {
      const v = db.prepare('SELECT id, name FROM vehicles WHERE id = ?').get(vehicleId) as { id: string; name: string } | undefined
      if (!v) return void res.status(422).json({ error: 'Ce véhicule n’existe pas.' })
      if (db.prepare('SELECT 1 FROM assignments WHERE event_id = ? AND vehicle_id = ?').get(e.id, vehicleId)) return void res.status(409).json({ error: 'Ce véhicule est déjà affecté à cet événement.' })
      conflicts = findConflicts({ slot, others: ctx.byVehicle.get(v.id) ?? [] })
      label = v.name
    }

    const forceReason = str(req.body?.forceReason)
    if (conflicts.length > 0) {
      if (!forceReason) return void res.status(409).json({ error: `Conflit : ${conflicts.map((c) => c.message).join(' ; ')}.`, conflicts })
      if (req.user!.role !== 'admin_ceo') return void res.status(403).json({ error: 'Seul l’administrateur (CEO) peut forcer une affectation en conflit.', conflicts })
      if (forceReason.length > 500) return void res.status(422).json({ error: 'Le motif est trop long (500 caractères au maximum).' })
    }

    const id = newId()
    db.transaction(() => {
      db.prepare('INSERT INTO assignments (id, event_id, user_id, vehicle_id, role_on_event, forced_reason, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)').run(
        id, e.id, userId, vehicleId, role, conflicts.length > 0 ? forceReason : null, req.user!.id, nowIso(),
      )
      audit(db, 'assignments', id, e.id, 'affectation', null, `${label}${role ? ` (${role})` : ''}${conflicts.length > 0 ? ` — FORCÉ : ${conflicts.map((c) => c.message).join(' ; ')} — motif : ${forceReason}` : ''}`, req.user!.id)
      if (userId) notify(db, [userId], e.id, 'affectation', `Nouvelle affectation : ${e.reference}`, [`Vous êtes affecté à ${titleOf(db, e)} le ${e.event_date}.`])
    })()
    res.status(201).json({ id })
  })

  r.delete('/:assignmentId', (req, res) => {
    const a = db.prepare('SELECT a.*, u.first_name, u.last_name, v.name AS vehicle_name FROM assignments a LEFT JOIN users u ON u.id = a.user_id LEFT JOIN vehicles v ON v.id = a.vehicle_id WHERE a.id = ?').get(req.params.assignmentId) as
      | { id: string; event_id: string; user_id: string | null; role_on_event: string | null; first_name: string | null; last_name: string | null; vehicle_name: string | null }
      | undefined
    if (!a) return void res.status(404).json({ error: 'Affectation introuvable.' })
    const e = getEvent(db, a.event_id)!
    if (e.status === 'cloture') return void res.status(409).json({ error: 'L’événement est clôturé : les affectations ne se modifient plus.' })
    db.transaction(() => {
      db.prepare('DELETE FROM assignments WHERE id = ?').run(a.id)
      audit(db, 'assignments', a.id, a.event_id, 'affectation', `${a.first_name ? `${a.first_name} ${a.last_name}` : a.vehicle_name}${a.role_on_event ? ` (${a.role_on_event})` : ''}`, null, req.user!.id)
      if (a.user_id) notify(db, [a.user_id], e.id, 'affectation', `Affectation retirée : ${e.reference}`, [`Vous n’êtes plus affecté à ${titleOf(db, e)} le ${e.event_date}.`])
    })()
    res.json({ ok: true })
  })

  // US7-6 : planning de la semaine (lundi → dimanche) : qui est affecté où.
  r.get('/week', (req, res) => {
    const start = mondayOf(/^\d{4}-\d{2}-\d{2}$/.test(String(req.query.start)) ? String(req.query.start) : todayIso())
    const days = weekDays(start)
    const rows = db.prepare("SELECT * FROM events WHERE status IN ('commande','en_cours','cloture') AND event_date BETWEEN ? AND ? ORDER BY event_date, start_time").all(days[0], days[6]) as EventRow[]
    res.json({
      start,
      days: days.map((date) => ({
        date,
        events: rows.filter((e) => e.event_date === date).map((e) => {
          const a = assignmentsOf(db, e.id)
          const coverage = coverageForEvent(db, e)
          return {
            ...brief(e), coverage, complete: isFullyCovered(coverage),
            people: a.filter((x) => x.userId).map((x) => ({ name: x.name!, role: x.role! })),
            vehicles: a.filter((x) => x.vehicleId).map((x) => x.vehicleName!),
          }
        }),
      })),
    })
  })

  return r
}
