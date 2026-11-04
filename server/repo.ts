// Règles de données gérées côté serveur : référence EV-AAAA-NNNN et historique des modifications.
// Le navigateur n'intervient jamais dans ces deux mécanismes.

import { formatReference } from '../src/domain/reference.ts'
import { TIME_ZONE } from '../src/domain/format.ts'
import type { Db } from './db.ts'
import { newId, nowIso } from './db.ts'

// US12-5 : référence attribuée ici, dans la transaction de création (compteur annuel + contrainte UNIQUE).
export function nextReference(db: Db, now: Date = new Date()): string {
  const year = Number(new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric' }).format(now))
  db.prepare('INSERT INTO reference_counters (year, last_value) VALUES (?, 1) ON CONFLICT (year) DO UPDATE SET last_value = last_value + 1').run(year)
  const row = db.prepare('SELECT last_value FROM reference_counters WHERE year = ?').get(year) as { last_value: number }
  return formatReference(year, row.last_value)
}

// Historique : une ligne par champ réellement modifié.
export function audit(db: Db, table: string, recordId: string, eventId: string | null, field: string, oldValue: unknown, newValue: unknown, userId: string | null) {
  const str = (v: unknown) => (v === null || v === undefined ? null : String(v))
  if (str(oldValue) === str(newValue)) return
  db.prepare('INSERT INTO audit_log (table_name, record_id, event_id, field, old_value, new_value, changed_by, changed_at) VALUES (?,?,?,?,?,?,?,?)').run(
    table, recordId, eventId, field, str(oldValue), str(newValue), userId, nowIso(),
  )
}

// Compare deux enregistrements et journalise chaque champ modifié.
export function auditDiff(db: Db, table: string, recordId: string, eventId: string | null, before: Record<string, unknown>, after: Record<string, unknown>, userId: string | null) {
  for (const key of Object.keys(after)) audit(db, table, recordId, eventId, key, before[key], after[key], userId)
}

export type EventFields = {
  client_id: string | null
  event_date: string | null
  start_time: string | null
  end_time: string | null
  location: string | null
  guest_count: number | null
  service_type: string | null
  notes: string | null
  onsite_contact: string | null
}

// Création d'un dossier (brouillon ou complet), avec sa référence et sa ligne d'historique, en une transaction.
export function insertEvent(db: Db, fields: EventFields, status: string, userId: string | null): { id: string; reference: string } {
  return db.transaction(() => {
    const id = newId()
    const reference = nextReference(db)
    const now = nowIso()
    db.prepare(
      `INSERT INTO events (id, reference, status, client_id, event_date, start_time, end_time, location, guest_count, service_type, notes, onsite_contact, created_by, created_at, updated_at)
       VALUES (@id, @reference, @status, @client_id, @event_date, @start_time, @end_time, @location, @guest_count, @service_type, @notes, @onsite_contact, @created_by, @now, @now)`,
    ).run({ ...fields, id, reference, status, created_by: userId, now })
    audit(db, 'events', id, id, '(création)', null, reference, userId)
    return { id, reference }
  })()
}
