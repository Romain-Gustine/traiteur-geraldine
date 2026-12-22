// US4A : lecture en base de ce qu'exige un dossier et de ce que l'entreprise peut mobiliser un jour donné,
// puis application de la règle pure de src/domain/feasibility.ts. Aucune règle métier ici : seulement des requêtes.

import {
  checkFeasibility,
  suggestNeeds,
  type Demand,
  type FeasibilityReport,
  type ResourceNeeds,
  type Supply,
} from '../src/domain/feasibility.ts'
import type { Db } from './db.ts'
import { needsPer } from './settings.ts'

type NeedsRow = { serveur: number; cuisinier: number; chauffeur: number; vehicule: number; customized: number }
export type EventForFeasibility = { id: string; reference: string; status: string; event_date: string | null; guest_count: number | null; service_type: string | null }

// Besoins enregistrés pour le dossier, sinon proposition de la règle (stored = false).
export function loadNeeds(db: Db, e: Pick<EventForFeasibility, 'id' | 'guest_count' | 'service_type'>): { needs: ResourceNeeds; stored: boolean; customized: boolean; suggestion: ResourceNeeds } {
  const suggestion = suggestNeeds(e.guest_count ?? 1, e.service_type, needsPer(db))
  const row = db.prepare('SELECT serveur, cuisinier, chauffeur, vehicule, customized FROM event_needs WHERE event_id = ?').get(e.id) as NeedsRow | undefined
  if (!row) return { needs: suggestion, stored: false, customized: false, suggestion }
  return { needs: { serveur: row.serveur, cuisinier: row.cuisinier, chauffeur: row.chauffeur, vehicule: row.vehicule }, stored: true, customized: row.customized === 1, suggestion }
}

export function loadItemNeeds(db: Db, eventId: string): Record<string, number> {
  const rows = db.prepare('SELECT item_id, quantity FROM event_item_needs WHERE event_id = ?').all(eventId) as { item_id: string; quantity: number }[]
  return Object.fromEntries(rows.map((r) => [r.item_id, r.quantity]))
}

// US3 : une absence VALIDÉE (hors « disponibilité ») couvrant la date rend la personne indisponible.
const NOT_ABSENT = `NOT EXISTS (SELECT 1 FROM absences a WHERE a.user_id = u.id AND a.status = 'validee' AND a.type <> 'disponibilite' AND a.start_date <= @d AND a.end_date >= @d)`
// Un flexi-job n'est compté en renfort que s'il a déclaré (et fait valider) une disponibilité couvrant la date.
const FLEXI_DECLARED = `EXISTS (SELECT 1 FROM absences a WHERE a.user_id = u.id AND a.status = 'validee' AND a.type = 'disponibilite' AND a.start_date <= @d AND a.end_date >= @d)`

export function supplyFor(db: Db, date: string): Supply {
  const staff = { serveur: 0, cuisinier: 0, chauffeur: 0 }
  const rows = db
    .prepare(`SELECT u.field_subtype AS kind, COUNT(*) AS n FROM users u WHERE u.role = 'employe_terrain' AND u.field_subtype IN ('serveur','cuisinier','chauffeur') AND ${NOT_ABSENT} GROUP BY u.field_subtype`)
    .all({ d: date }) as { kind: keyof typeof staff; n: number }[]
  for (const r of rows) staff[r.kind] = r.n
  const flexi = (db.prepare(`SELECT COUNT(*) AS n FROM users u WHERE u.role = 'employe_terrain' AND u.field_subtype = 'flexi_job' AND ${NOT_ABSENT} AND ${FLEXI_DECLARED}`).get({ d: date }) as { n: number }).n
  const vehicles = (db.prepare('SELECT COUNT(*) AS n FROM vehicles').get() as { n: number }).n
  const items: Supply['items'] = {}
  for (const i of db.prepare('SELECT id, name, unit, stock_quantity FROM critical_items').all() as { id: string; name: string; unit: string; stock_quantity: number }[]) {
    items[i.id] = { name: i.name, unit: i.unit, stock: i.stock_quantity }
  }
  return { staff, flexi, vehicles, items }
}

// Dossiers qui mobilisent des ressources ce jour-là : Commandé ou En cours (US4A), plus éventuellement celui qu'on valide.
export function demandsFor(db: Db, date: string, alsoEventId?: string): Demand[] {
  const rows = db
    .prepare(
      `SELECT id, reference, guest_count, service_type FROM events
       WHERE event_date = ? AND (status IN ('commande','en_cours') OR id = ?) ORDER BY reference`,
    )
    .all(date, alsoEventId ?? '') as Pick<EventForFeasibility, 'id' | 'reference' | 'guest_count' | 'service_type'>[]
  return rows.map((r) => ({ eventId: r.id, reference: r.reference, needs: loadNeeds(db, r).needs, items: loadItemNeeds(db, r.id) }))
}

// Rapport de faisabilité d'un dossier (null si la date n'est pas encore connue).
export function feasibilityFor(db: Db, e: EventForFeasibility): FeasibilityReport | null {
  if (!e.event_date) return null
  return checkFeasibility(e.event_date, demandsFor(db, e.event_date, e.id), supplyFor(db, e.event_date), e.id)
}
