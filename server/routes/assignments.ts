import { Router } from 'express'
import { ASSIGN_ROLES, eligibleRoles, findConflicts, isFirmConflict, isFullyCovered, type AssignRole, type Conflict, type OtherBooking } from '../../src/domain/assignments.ts'
import { addDays, eventInterval, intervalsOverlap, mondayOf, weekDays, type Interval } from '../../src/domain/dates.ts'
import type { FieldSubtype, Role } from '../../src/domain/roles.ts'
import { todayIso } from '../../src/domain/format.ts'
import { HR, requireRole } from '../auth.ts'
import type { Db } from '../db.ts'
import { newId, nowIso } from '../db.ts'
import { assignmentsOf, coverageForEvent, getEvent, slotOf, titleOf, type EventRow } from '../eventData.ts'
import { loadNeeds } from '../feasibility.ts'
import { checkHours, defaultHours, SHIFT_PLACE_LABELS, SHIFT_PLACES, type ShiftPlace } from '../../src/domain/shifts.ts'
import { loadSettings } from '../settings.ts'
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
    // Une journée planifiée en cuisine ou au dépôt occupe aussi la personne.
    const shifts = db.prepare('SELECT user_id, day, start_time, end_time, place FROM work_shifts WHERE day BETWEEN ? AND ?').all(from, to) as { user_id: string; day: string; start_time: string; end_time: string; place: ShiftPlace }[]
    for (const s of shifts) byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), { reference: '', slot: eventInterval(s.day, s.start_time, s.end_time), label: SHIFT_PLACE_LABELS[s.place] }])
    return { byUser, byVehicle }
  }

  type AbsRow = { user_id: string; start_date: string; end_date: string; type: string }
  const validatedRanges = (from: string, to: string) =>
    db.prepare("SELECT user_id, start_date, end_date, type FROM absences WHERE status = 'validee' AND end_date >= ? AND start_date <= ?").all(from, to) as AbsRow[]

  type Person = { id: string; first_name: string; last_name: string; role: Role; field_subtype: FieldSubtype | null; can_lead: number }
  const people = () =>
    db.prepare("SELECT id, first_name, last_name, role, field_subtype, can_lead FROM users WHERE role IN ('employe_terrain','maitre_hotel') ORDER BY last_name, first_name").all() as Person[]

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

  const hoursOf = (a: { role: AssignRole | null; startTime: string | null; endTime: string | null }, e: EventRow) =>
    a.startTime && a.endTime ? { start: a.startTime, end: a.endTime } : defaultHours(a.role ?? 'serveur', e.start_time ?? '00:00', e.end_time ?? '23:59', loadSettings(db).departure_lead_minutes)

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
    // 6.1 : les cuisiniers n'apparaissent pas (aucun poste possible sur un événement).
    const candidates = people().filter((p) => eligibleRoles({ role: p.role, fieldSubtype: p.field_subtype }).length > 0).map((p) => ({
      id: p.id, name: `${p.first_name} ${p.last_name}`, role: p.role, fieldSubtype: p.field_subtype,
      roles: eligibleRoles({ role: p.role, fieldSubtype: p.field_subtype, canLead: p.can_lead === 1 }), alreadyAssigned: taken.has(p.id), conflicts: personConflicts(slot, p, ctx),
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
    res.json({ event: { ...brief(e), notes: e.notes }, needs: loadNeeds(db, e).needs, coverage: coverageForEvent(db, e), assigned: assigned.map((a) => ({ ...a, hours: a.role ? hoursOf(a, e) : null })), candidates, vehicles, absences })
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
      const roles = p ? eligibleRoles({ role: p.role, fieldSubtype: p.field_subtype, canLead: p.can_lead === 1 }) : []
      if (!p || roles.length === 0) return void res.status(422).json({ error: p?.field_subtype === 'cuisinier' ? 'Un cuisinier ne va pas sur le lieu d’un événement : planifiez-le un jour en cuisine.' : 'Cette personne ne peut pas être affectée à un événement.' })
      const asked = str(req.body?.roleOnEvent) as AssignRole | null
      role = roles.length === 1 ? roles[0] : asked && roles.includes(asked) ? asked : null
      if (!role) return void res.status(422).json({ error: 'Indiquez le poste à tenir (serveur, chauffeur ou maître d’hôtel s’il y est habitué) pour ce flexi-job.' })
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
    // 6.2 : congé validé = blocage ferme, pour tout le monde, CEO compris. Aucun motif ne permet de passer outre.
    const firm = conflicts.filter(isFirmConflict)
    if (firm.length > 0) return void res.status(409).json({ error: `Affectation impossible : ${firm.map((c) => c.message).join(' ; ')}. Choisissez une autre personne.`, conflicts, firm: true })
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

  // ---------- 6.2 : heures de chacun, et qui fait quoi ----------
  // Une journée : tout le personnel, groupé par poste à l'écran, avec ses événements, sa journée planifiée ou son absence.
  r.get('/day', (req, res) => {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.day)) ? String(req.query.day) : todayIso()
    const events = db.prepare("SELECT * FROM events WHERE status IN ('commande','en_cours','cloture') AND event_date = ? ORDER BY start_time").all(day) as EventRow[]
    const work = events.flatMap((e) => assignmentsOf(db, e.id).filter((a) => a.userId && a.role).map((a) => ({ userId: a.userId!, assignmentId: a.id, eventId: e.id, title: titleOf(db, e), location: e.location, role: a.role!, encoded: a.startTime !== null, closed: e.status === 'cloture', ...hoursOf(a, e) })))
    const shifts = db.prepare('SELECT id, user_id, start_time, end_time, place FROM work_shifts WHERE day = ?').all(day) as { id: string; user_id: string; start_time: string; end_time: string; place: ShiftPlace }[]
    const ranges = validatedRanges(day, day)
    res.json({
      day, today: todayIso(),
      people: people().map((p) => {
        const mine = ranges.filter((a) => a.user_id === p.id)
        const s = shifts.find((x) => x.user_id === p.id)
        return {
          id: p.id, name: `${p.first_name} ${p.last_name}`, role: p.role, fieldSubtype: p.field_subtype, canLead: p.can_lead === 1,
          absent: mine.some((a) => a.type !== 'disponibilite'), available: p.field_subtype !== 'flexi_job' || mine.some((a) => a.type === 'disponibilite'),
          events: work.filter((w) => w.userId === p.id).map(({ userId: _u, ...w }) => w),
          shift: s ? { id: s.id, start: s.start_time, end: s.end_time, place: s.place } : null,
        }
      }),
    })
  })

  // Heures d'une personne sur un événement.
  r.put('/hours/:assignmentId', (req, res) => {
    const a = db.prepare('SELECT a.*, u.first_name, u.last_name FROM assignments a JOIN users u ON u.id = a.user_id WHERE a.id = ?').get(req.params.assignmentId) as { id: string; event_id: string; user_id: string; start_time: string | null; end_time: string | null; first_name: string; last_name: string } | undefined
    if (!a) return void res.status(404).json({ error: 'Affectation introuvable.' })
    if (getEvent(db, a.event_id)!.status === 'cloture') return void res.status(409).json({ error: 'L’événement est clôturé : les heures ne se modifient plus.' })
    const h = checkHours(req.body?.start, req.body?.end)
    if (!h.ok) return void res.status(422).json({ error: h.reason })
    db.transaction(() => {
      db.prepare('UPDATE assignments SET start_time = ?, end_time = ? WHERE id = ?').run(h.start, h.end, a.id)
      audit(db, 'assignments', a.id, a.event_id, `heures_${a.first_name} ${a.last_name}`, a.start_time ? `${a.start_time} à ${a.end_time}` : 'proposées', `${h.start} à ${h.end}`, req.user!.id)
      notify(db, [a.user_id], a.event_id, 'heures', 'Vos heures de travail', [`${titleOf(db, getEvent(db, a.event_id)!)} : de ${h.start} à ${h.end}.`])
    })()
    res.json({ ok: true })
  })

  // Journée sans événement : cuisinier fixe, dépôt, renfort flexi-job en cuisine.
  r.post('/shifts', (req, res) => {
    const p = people().find((x) => x.id === req.body?.userId)
    const day = String(req.body?.day)
    const place = req.body?.place as ShiftPlace
    if (!p) return void res.status(422).json({ error: 'Choisissez une personne.' })
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) return void res.status(422).json({ error: 'Indiquez une date.' })
    if (!SHIFT_PLACES.includes(place)) return void res.status(422).json({ error: 'Choisissez un lieu de travail.' })
    if (p.field_subtype === 'cuisinier' && place !== 'cuisine') return void res.status(422).json({ error: 'Un cuisinier travaille à la cuisine centrale.' })
    if (place === 'cuisine' && p.field_subtype !== 'cuisinier' && p.field_subtype !== 'flexi_job') return void res.status(422).json({ error: 'Seuls un cuisinier ou un flexi-job se planifient en cuisine.' })
    const h = checkHours(req.body?.start, req.body?.end)
    if (!h.ok) return void res.status(422).json({ error: h.reason })
    const mine = validatedRanges(day, day).filter((a) => a.user_id === p.id)
    if (mine.some((a) => a.type !== 'disponibilite')) return void res.status(409).json({ error: `${p.first_name} ${p.last_name} est en congé validé ce jour-là.` })
    if (p.field_subtype === 'flexi_job' && !mine.some((a) => a.type === 'disponibilite')) return void res.status(409).json({ error: `${p.first_name} ${p.last_name} n’a pas de disponibilité validée ce jour-là.` })
    const slot = eventInterval(day, h.start, h.end)
    const clash = (db.prepare("SELECT e.* FROM assignments a JOIN events e ON e.id = a.event_id WHERE a.user_id = ? AND e.status IN ('commande','en_cours') AND e.event_date BETWEEN ? AND ?").all(p.id, addDays(day, -1), addDays(day, 1)) as EventRow[]).find((e) => intervalsOverlap(slot, slotOf(e)!))
    if (clash) return void res.status(409).json({ error: `${p.first_name} ${p.last_name} est déjà pris par ${titleOf(db, clash)} (${clash.reference}) à ces heures-là.` })
    db.transaction(() => {
      db.prepare('INSERT INTO work_shifts (id, user_id, day, start_time, end_time, place, created_by, created_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT (user_id, day) DO UPDATE SET start_time = excluded.start_time, end_time = excluded.end_time, place = excluded.place').run(newId(), p.id, day, h.start, h.end, place, req.user!.id, nowIso())
      audit(db, 'work_shifts', p.id, null, `journee_${day}`, null, `${SHIFT_PLACE_LABELS[place]}, ${h.start} à ${h.end}`, req.user!.id)
      notify(db, [p.id], null, 'heures', 'Vos heures de travail', [`Le ${day.slice(8)}/${day.slice(5, 7)}, ${SHIFT_PLACE_LABELS[place].toLowerCase()} : de ${h.start} à ${h.end}.`])
    })()
    res.status(201).json({ ok: true })
  })
  r.delete('/shifts/:id', (req, res) => {
    const s = db.prepare('SELECT id, user_id, day FROM work_shifts WHERE id = ?').get(req.params.id) as { id: string; user_id: string; day: string } | undefined
    if (!s) return void res.status(404).json({ error: 'Journée introuvable.' })
    db.transaction(() => {
      db.prepare('DELETE FROM work_shifts WHERE id = ?').run(s.id)
      audit(db, 'work_shifts', s.user_id, null, `journee_${s.day}`, 'planifiée', null, req.user!.id)
    })()
    res.json({ ok: true })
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
