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
import { kitchenCapacity, type KitchenCapacity } from '../src/domain/kitchen.ts'
import type { Db } from './db.ts'

type NeedsRow = { serveur: number; chauffeur: number; vehicule: number; customized: number }
export type EventForFeasibility = { id: string; reference: string; status: string; event_date: string | null; guest_count: number | null; service_type: string | null }

// Besoins enregistrés pour le dossier, sinon proposition de la règle (stored = false).
export function loadNeeds(db: Db, e: Pick<EventForFeasibility, 'id' | 'guest_count' | 'service_type'>): { needs: ResourceNeeds; stored: boolean; customized: boolean; suggestion: ResourceNeeds } {
  const suggestion = suggestNeeds(e.guest_count ?? 1, e.service_type)
  const row = db.prepare('SELECT serveur, chauffeur, vehicule, customized FROM event_needs WHERE event_id = ?').get(e.id) as NeedsRow | undefined
  if (!row) return { needs: suggestion, stored: false, customized: false, suggestion }
  return { needs: { serveur: row.serveur, chauffeur: row.chauffeur, vehicule: row.vehicule }, stored: true, customized: row.customized === 1, suggestion }
}

export function loadItemNeeds(db: Db, eventId: string): Record<string, number> {
  const rows = db.prepare('SELECT item_id, quantity FROM event_item_needs WHERE event_id = ?').all(eventId) as { item_id: string; quantity: number }[]
  return Object.fromEntries(rows.map((r) => [r.item_id, r.quantity]))
}

// US3 : une absence VALIDÉE (hors « disponibilité ») couvrant la date rend la personne indisponible.
const NOT_ABSENT = `NOT EXISTS (SELECT 1 FROM absences a WHERE a.user_id = u.id AND a.status = 'validee' AND a.type <> 'disponibilite' AND a.start_date <= @d AND a.end_date >= @d)`
// Un flexi-job n'est compté en renfort que s'il a déclaré (et fait valider) une disponibilité couvrant la date.
const FLEXI_DECLARED = `EXISTS (SELECT 1 FROM absences a WHERE a.user_id = u.id AND a.status = 'validee' AND a.type = 'disponibilite' AND a.start_date <= @d AND a.end_date >= @d)`

// 6.1 : capacité de la cuisine centrale pour UN JOUR de production, toutes commandes confondues (jamais par événement).
// Présents = cuisiniers permanents planifiés ce jour-là par les RH (s'il n'y a encore aucune heure encodée : tous ceux qui ne sont
// pas absents), plus les renforts flexi-jobs planifiés en cuisine.
export function kitchenCapacityFor(db: Db, date: string, alsoEventId = ''): KitchenCapacity {
  const guests = (db.prepare("SELECT COALESCE(SUM(guest_count), 0) AS n FROM events WHERE event_date = ? AND (status IN ('commande','en_cours') OR id = ?)").get(date, alsoEventId) as { n: number }).n
  const rows = db
    .prepare(`SELECT u.field_subtype = 'cuisinier' AS fixed, EXISTS (SELECT 1 FROM work_shifts s WHERE s.user_id = u.id AND s.day = @d AND s.place = 'cuisine') AS planned FROM users u WHERE u.role = 'employe_terrain' AND ${NOT_ABSENT}`)
    .all({ d: date }) as { fixed: number; planned: number }[]
  const planned = rows.filter((r) => r.planned)
  const cooks = planned.some((r) => r.fixed) ? planned.length : rows.filter((r) => r.fixed).length + planned.length
  return kitchenCapacity(date, guests, cooks)
}

export function supplyFor(db: Db, date: string, alsoEventId?: string): Supply {
  const staff = { serveur: 0, chauffeur: 0 }
  const rows = db
    .prepare(`SELECT u.field_subtype AS kind, COUNT(*) AS n FROM users u WHERE u.role = 'employe_terrain' AND u.field_subtype IN ('serveur','chauffeur') AND ${NOT_ABSENT} GROUP BY u.field_subtype`)
    .all({ d: date }) as { kind: keyof typeof staff; n: number }[]
  for (const r of rows) staff[r.kind] = r.n
  const flexi = (db.prepare(`SELECT COUNT(*) AS n FROM users u WHERE u.role = 'employe_terrain' AND u.field_subtype = 'flexi_job' AND ${NOT_ABSENT} AND ${FLEXI_DECLARED}`).get({ d: date }) as { n: number }).n
  const vehicles = (db.prepare('SELECT COUNT(*) AS n FROM vehicles').get() as { n: number }).n
  const items: Supply['items'] = {}
  for (const i of db.prepare('SELECT id, name, unit, stock_quantity FROM critical_items').all() as { id: string; name: string; unit: string; stock_quantity: number }[]) {
    items[i.id] = { name: i.name, unit: i.unit, stock: i.stock_quantity }
  }
  return { staff, flexi, vehicles, items, kitchen: kitchenCapacityFor(db, date, alsoEventId) }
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
  return checkFeasibility(e.event_date, demandsFor(db, e.event_date, e.id), supplyFor(db, e.event_date, e.id), e.id)
}
