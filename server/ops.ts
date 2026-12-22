// 6.1, 6.8 : production de la cuisine centrale, contrôles au départ, matériel. Lectures et écritures partagées par plusieurs
// routes. AUCUNE table de prix n'est lue ici : ces données vont aux rôles sans accès financier.
import { buildChecklist, canCheckList, CHECKLISTS, type Checklist, type ChecklistId, type CheckSource } from '../src/domain/checklists.ts'
import { addDays } from '../src/domain/dates.ts'
import { sameNeeds, suggestNeeds, type ResourceNeeds } from '../src/domain/feasibility.ts'
import { groupDishes, isCooked, type Dish, type DishNeed } from '../src/domain/kitchen.ts'
import { departureTime, groupMaterial, type MaterialLine } from '../src/domain/material.ts'
import type { SessionUser } from './auth.ts'
import type { Db } from './db.ts'
import { nowIso } from './db.ts'
import { titleOf, type EventRow } from './eventData.ts'
import { kitchenCapacityFor, loadItemNeeds, loadNeeds } from './feasibility.ts'
import { audit } from './repo.ts'
import { loadSettings } from './settings.ts'

// ---------- Besoins ----------
export function saveNeeds(db: Db, e: EventRow, next: ResourceNeeds, items: { itemId: string; quantity: number }[], userId: string): void {
  const before = loadNeeds(db, e)
  const beforeItems = loadItemNeeds(db, e.id)
  db.transaction(() => {
    const customized = sameNeeds(next, suggestNeeds(e.guest_count ?? 1, e.service_type)) ? 0 : 1
    db.prepare(
      `INSERT INTO event_needs (event_id, serveur, chauffeur, vehicule, customized, updated_by, updated_at) VALUES (?,?,?,?,?,?,?)
       ON CONFLICT (event_id) DO UPDATE SET serveur=excluded.serveur, chauffeur=excluded.chauffeur, vehicule=excluded.vehicule, customized=excluded.customized, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
    ).run(e.id, next.serveur, next.chauffeur, next.vehicule, customized, userId, nowIso())
    for (const k of ['serveur', 'chauffeur', 'vehicule'] as const) audit(db, 'event_needs', e.id, e.id, `besoin_${k}`, before.needs[k], next[k], userId)
    const names = new Map((db.prepare('SELECT id, name FROM critical_items').all() as { id: string; name: string }[]).map((x) => [x.id, x.name]))
    db.prepare('DELETE FROM event_item_needs WHERE event_id = ?').run(e.id)
    const kept = items.filter((i) => i.quantity > 0)
    for (const i of kept) db.prepare('INSERT INTO event_item_needs (event_id, item_id, quantity) VALUES (?,?,?) ON CONFLICT (event_id, item_id) DO UPDATE SET quantity = excluded.quantity').run(e.id, i.itemId, i.quantity)
    for (const id of new Set([...Object.keys(beforeItems), ...kept.map((i) => i.itemId)])) {
      audit(db, 'event_item_needs', e.id, e.id, `article_${names.get(id)}`, beforeItems[id] ?? 0, kept.find((i) => i.itemId === id)?.quantity ?? 0, userId)
    }
  })()
}

export type MaterialRow = { id: string; name: string; unit: string; kind: string; stock_quantity: number }
export const materials = (db: Db): MaterialRow[] => db.prepare('SELECT id, name, unit, kind, stock_quantity FROM critical_items ORDER BY kind, name').all() as MaterialRow[]

export const departureOf = (db: Db, startTime: string | null): string | null => departureTime(startTime, loadSettings(db).departure_lead_minutes)

// ---------- Cuisine centrale (6.1) ----------
export function dishesOf(db: Db, day: string): Dish[] {
  const rows = db
    .prepare(
      `SELECT l.product_id, l.quantity, p.name, p.unit, p.category, e.start_time FROM quote_lines l
       JOIN products p ON p.id = l.product_id JOIN events e ON e.id = l.event_id WHERE e.event_date = ? AND e.status IN ('commande','en_cours')`,
    )
    .all(day) as { product_id: string; quantity: number; name: string; unit: string; category: string; start_time: string | null }[]
  const lead = loadSettings(db).departure_lead_minutes
  return groupDishes(rows.map((r): DishNeed => ({ productId: r.product_id, name: r.name, unit: r.unit, category: r.category, quantity: r.quantity, readyTime: departureTime(r.start_time, lead) })))
}

export const KITCHEN_DAYS = 7
export const kitchenDays = (db: Db, from: string) =>
  Array.from({ length: KITCHEN_DAYS }, (_, i) => addDays(from, i)).map((day) => ({ day, dishes: dishesOf(db, day), capacity: kitchenCapacityFor(db, day) }))

// Plats d'un événement, sans quantité : ce que le chauffeur livre (6.6 : pas de couverts).
export const cookedLabels = (db: Db, eventId: string): string[] =>
  (db.prepare('SELECT l.label, p.category FROM quote_lines l JOIN products p ON p.id = l.product_id WHERE l.event_id = ? ORDER BY l.position, l.created_at').all(eventId) as { label: string; category: string }[])
    .filter((l) => isCooked(l.category) || l.category === 'Boissons').map((l) => l.label)

// ---------- Matériel (6.8) ----------
export function materialOf(db: Db, day: string): MaterialLine[] {
  const rows = db
    .prepare(
      `SELECT i.id, i.name, i.unit, i.stock_quantity, n.quantity, e.id AS event_id, e.start_time, e.service_type, e.client_id FROM event_item_needs n
       JOIN critical_items i ON i.id = n.item_id JOIN events e ON e.id = n.event_id
       WHERE i.kind = 'materiel' AND e.event_date = ? AND e.status IN ('commande','en_cours') ORDER BY e.start_time`,
    )
    .all(day) as { id: string; name: string; unit: string; stock_quantity: number; quantity: number; event_id: string; start_time: string | null; service_type: string | null; client_id: string | null }[]
  const lead = loadSettings(db).departure_lead_minutes
  return groupMaterial(rows.map((r) => ({ itemId: r.id, name: r.name, unit: r.unit, stock: r.stock_quantity, quantity: r.quantity, eventId: r.event_id, title: titleOf(db, r), departure: departureTime(r.start_time, lead) })))
}

// ---------- Contrôles au moment du départ (6.8) ----------
function checkSources(db: Db, list: ChecklistId, eventId: string): CheckSource[] {
  if (list === 'materiel') return db.prepare("SELECT i.id AS key, i.name AS label, n.quantity, i.unit FROM event_item_needs n JOIN critical_items i ON i.id = n.item_id WHERE n.event_id = ? AND i.kind = 'materiel' ORDER BY i.name").all(eventId) as CheckSource[]
  return db.prepare('SELECT l.id AS key, l.label, l.quantity, p.unit, p.category FROM quote_lines l JOIN products p ON p.id = l.product_id WHERE l.event_id = ? ORDER BY l.position, l.created_at').all(eventId) as CheckSource[]
}

export const canCheck = (list: ChecklistId, e: Pick<EventRow, 'status' | 'departed_at'>, user: SessionUser): boolean =>
  (e.status === 'commande' || e.status === 'en_cours') && !e.departed_at && canCheckList(user.role, list)

export function checklistsOf(db: Db, e: Pick<EventRow, 'id' | 'status' | 'departed_at'>, user: SessionUser): Checklist[] {
  return CHECKLISTS.map((list) => {
    const marks = db.prepare('SELECT m.item_key AS key, m.quantity, u.first_name AS by FROM checklist_marks m LEFT JOIN users u ON u.id = m.checked_by WHERE m.event_id = ? AND m.list = ?').all(e.id, list) as { key: string; quantity: number; by: string | null }[]
    return buildChecklist(list, checkSources(db, list, e.id), marks, canCheck(list, e, user))
  })
}

export function setCheck(db: Db, eventId: string, list: ChecklistId, key: string, checked: boolean, userId: string): boolean {
  const s = checkSources(db, list, eventId).find((x) => x.key === key)
  if (!s) return false
  db.transaction(() => {
    db.prepare('DELETE FROM checklist_marks WHERE event_id = ? AND list = ? AND item_key = ?').run(eventId, list, key)
    if (checked) db.prepare('INSERT INTO checklist_marks (event_id, list, item_key, quantity, checked_by, checked_at) VALUES (?,?,?,?,?,?)').run(eventId, list, key, s.quantity, userId, nowIso())
    audit(db, 'checklist_marks', eventId, eventId, `controle_${s.label}`, checked ? 'à faire' : 'fait', checked ? 'fait' : 'à faire', userId)
  })()
  return true
}
