// Lectures partagées par plusieurs modules (affectations, planning, fiche, tableau de bord…).
// Aucune donnée financière ici : ces fonctions peuvent alimenter les routes ouvertes au terrain.

import { coverageOf, type AssignRole, type CoverageLine } from '../src/domain/assignments.ts'
import { eventInterval, type Interval } from '../src/domain/dates.ts'
import { eventTitle } from '../src/domain/eventTitle.ts'
import type { Db } from './db.ts'
import { loadNeeds } from './feasibility.ts'

export type EventRow = {
  id: string
  reference: string
  status: string
  client_id: string | null
  event_date: string | null
  start_time: string | null
  end_time: string | null
  location: string | null
  guest_count: number | null
  service_type: string | null
  notes: string | null
  onsite_contact: string | null
  archived_at: string | null
  follow_up_on: string | null
  departed_at: string | null
  departed_by: string | null
  departure_note: string | null
  updated_at: string
}

export const getEvent = (db: Db, id: string) => db.prepare('SELECT * FROM events WHERE id = ?').get(id) as EventRow | undefined

export function clientLabel(db: Db, clientId: string | null): { company: string | null; lastName: string } | null {
  if (!clientId) return null
  const c = db.prepare('SELECT company, last_name FROM clients WHERE id = ?').get(clientId) as { company: string | null; last_name: string } | undefined
  return c ? { company: c.company, lastName: c.last_name } : null
}

export const titleOf = (db: Db, e: Pick<EventRow, 'service_type' | 'client_id'>): string => eventTitle(e.service_type, clientLabel(db, e.client_id))

export const slotOf = (e: Pick<EventRow, 'event_date' | 'start_time' | 'end_time'>): Interval | null => (e.event_date ? eventInterval(e.event_date, e.start_time, e.end_time) : null)

export type AssignmentView = {
  id: string
  userId: string | null
  name: string | null
  role: AssignRole | null
  fieldSubtype: string | null
  vehicleId: string | null
  vehicleName: string | null
  plate: string | null
  forcedReason: string | null
  startTime: string | null // heures encodées par les RH pour cette personne (vides = heures proposées)
  endTime: string | null
}

export function assignmentsOf(db: Db, eventId: string): AssignmentView[] {
  const rows = db
    .prepare(
      `SELECT a.id, a.user_id, a.role_on_event, a.vehicle_id, a.forced_reason, a.start_time, a.end_time, u.first_name, u.last_name, u.field_subtype, v.name AS vehicle_name, v.plate
       FROM assignments a LEFT JOIN users u ON u.id = a.user_id LEFT JOIN vehicles v ON v.id = a.vehicle_id
       WHERE a.event_id = ? ORDER BY a.role_on_event IS NULL, a.role_on_event, u.last_name, v.name`,
    )
    .all(eventId) as { id: string; user_id: string | null; role_on_event: AssignRole | null; vehicle_id: string | null; forced_reason: string | null; start_time: string | null; end_time: string | null; first_name: string | null; last_name: string | null; field_subtype: string | null; vehicle_name: string | null; plate: string | null }[]
  return rows.map((r) => ({
    id: r.id, userId: r.user_id, name: r.first_name ? `${r.first_name} ${r.last_name}` : null, role: r.role_on_event, fieldSubtype: r.field_subtype,
    vehicleId: r.vehicle_id, vehicleName: r.vehicle_name, plate: r.plate, forcedReason: r.forced_reason, startTime: r.start_time, endTime: r.end_time,
  }))
}

// US7-5 : couverture du besoin d'un dossier (« Serveurs : 3 / 5 »).
export function coverageForEvent(db: Db, e: Pick<EventRow, 'id' | 'guest_count' | 'service_type'>): CoverageLine[] {
  const assigned = assignmentsOf(db, e.id).map((a) => ({ role: a.role, vehicle: a.vehicleId !== null }))
  return coverageOf(loadNeeds(db, e).needs, assigned)
}

// US1 : menu résumé = lignes du devis SANS prix ni montant (la table quote_line_prices n'est jamais lue ici).
export function menuOf(db: Db, eventId: string): { label: string; quantity: number; unit: string }[] {
  return db
    .prepare('SELECT l.label, l.quantity, p.unit FROM quote_lines l JOIN products p ON p.id = l.product_id WHERE l.event_id = ? ORDER BY l.position, l.created_at')
    .all(eventId) as { label: string; quantity: number; unit: string }[]
}

// US8 et 6.3 : la facture est générée à la clôture ; « à facturer » = pas encore transmise au client.
export const toInvoiceCount = (db: Db): number =>
  (db.prepare('SELECT COUNT(*) AS n FROM invoices WHERE sent_at IS NULL').get() as { n: number }).n
