// V2 (6.2 à 6.7) : propositions, contrôles avant départ, notes, production de la cuisine. Lectures et écritures partagées par
// plusieurs routes. AUCUNE table de prix ni de coût n'est lue ici : ces données vont aux rôles sans accès financier.
import { suggestNeeds, type ResourceNeeds, sameNeeds } from '../src/domain/feasibility.ts'
import { buildChecklist, CHECKLISTS, type Checklist, type ChecklistId, type CheckSource } from '../src/domain/checklists.ts'
import { groupDishes, isCooked, type Dish, type DishNeed } from '../src/domain/kitchen.ts'
import { canValidateProposal, PROPOSAL_DOMAINS, suggestMaterial, suggestReadyTime, type ProposalDomain, type ProposalStatus } from '../src/domain/proposals.ts'
import type { SessionUser } from './auth.ts'
import type { Db } from './db.ts'
import { newId, nowIso } from './db.ts'
import { titleOf, type EventRow } from './eventData.ts'
import { loadItemNeeds, loadNeeds } from './feasibility.ts'
import { notify } from './notify.ts'
import { audit } from './repo.ts'
import { loadSettings, needsPer } from './settings.ts'

// ---------- Besoins ----------
export function saveNeeds(db: Db, e: EventRow, next: ResourceNeeds, items: { itemId: string; quantity: number }[], userId: string): void {
  const before = loadNeeds(db, e)
  const beforeItems = loadItemNeeds(db, e.id)
  db.transaction(() => {
    const customized = sameNeeds(next, suggestNeeds(e.guest_count ?? 1, e.service_type, needsPer(db))) ? 0 : 1
    db.prepare(
      `INSERT INTO event_needs (event_id, serveur, cuisinier, chauffeur, vehicule, customized, updated_by, updated_at) VALUES (?,?,?,?,?,?,?,?)
       ON CONFLICT (event_id) DO UPDATE SET serveur=excluded.serveur, cuisinier=excluded.cuisinier, chauffeur=excluded.chauffeur, vehicule=excluded.vehicule, customized=excluded.customized, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
    ).run(e.id, next.serveur, next.cuisinier, next.chauffeur, next.vehicule, customized, userId, nowIso())
    for (const k of ['serveur', 'cuisinier', 'chauffeur', 'vehicule'] as const) audit(db, 'event_needs', e.id, e.id, `besoin_${k}`, before.needs[k], next[k], userId)
    const names = new Map((db.prepare('SELECT id, name FROM critical_items').all() as { id: string; name: string }[]).map((x) => [x.id, x.name]))
    db.prepare('DELETE FROM event_item_needs WHERE event_id = ?').run(e.id)
    const kept = items.filter((i) => i.quantity > 0)
    for (const i of kept) db.prepare('INSERT INTO event_item_needs (event_id, item_id, quantity) VALUES (?,?,?) ON CONFLICT (event_id, item_id) DO UPDATE SET quantity = excluded.quantity').run(e.id, i.itemId, i.quantity)
    for (const id of new Set([...Object.keys(beforeItems), ...kept.map((i) => i.itemId)])) {
      audit(db, 'event_item_needs', e.id, e.id, `article_${names.get(id)}`, beforeItems[id] ?? 0, kept.find((i) => i.itemId === id)?.quantity ?? 0, userId)
    }
  })()
}

// ---------- Propositions (6.5) ----------
type ProposalRow = { domain: ProposalDomain; status: 'validee' | 'a_revalider'; ready_time: string | null; validated_at: string; by: string | null }
export const proposalRows = (db: Db, eventId: string): ProposalRow[] =>
  db.prepare("SELECT p.domain, p.status, p.ready_time, p.validated_at, u.first_name || ' ' || u.last_name AS by FROM event_proposals p LEFT JOIN users u ON u.id = p.validated_by WHERE p.event_id = ?").all(eventId) as ProposalRow[]

export function proposalStatuses(db: Db, eventId: string): Record<ProposalDomain, ProposalStatus> {
  const rows = proposalRows(db, eventId)
  return Object.fromEntries(PROPOSAL_DOMAINS.map((d) => [d, rows.find((r) => r.domain === d)?.status ?? 'a_valider'])) as Record<ProposalDomain, ProposalStatus>
}

export const readyTimeOf = (db: Db, e: Pick<EventRow, 'id' | 'start_time'>): string | null =>
  (db.prepare("SELECT ready_time FROM event_proposals WHERE event_id = ? AND domain = 'cuisine'").get(e.id) as { ready_time: string | null } | undefined)?.ready_time ?? suggestReadyTime(e.start_time, loadSettings(db).kitchen_lead_minutes)

export type MaterialRow = { id: string; name: string; unit: string; kind: string; stock_quantity: number }
export const materials = (db: Db): MaterialRow[] => db.prepare('SELECT id, name, unit, kind, stock_quantity FROM critical_items ORDER BY kind, name').all() as MaterialRow[]

export function proposalsOf(db: Db, e: EventRow, user: SessionUser) {
  const rows = proposalRows(db, e.id)
  const n = loadNeeds(db, e)
  const itemNeeds = loadItemNeeds(db, e.id)
  const suggested = suggestMaterial(e.guest_count ?? 1, e.service_type)
  const mats = materials(db).filter((m) => m.kind === 'materiel')
  const row = (d: ProposalDomain) => rows.find((r) => r.domain === d)
  const untouched = !row('logistique') && !mats.some((m) => itemNeeds[m.id])
  const head = (d: ProposalDomain) => ({ status: (row(d)?.status ?? 'a_valider') as ProposalStatus, validatedBy: row(d)?.by ?? null, validatedAt: row(d)?.validated_at ?? null, canValidate: canValidateProposal(user.role, d) && ['devis', 'commande', 'en_cours'].includes(e.status) })
  return {
    rh: { ...head('rh'), needs: { serveur: n.needs.serveur, cuisinier: n.needs.cuisinier, chauffeur: n.needs.chauffeur }, suggestion: { serveur: n.suggestion.serveur, cuisinier: n.suggestion.cuisinier, chauffeur: n.suggestion.chauffeur } },
    logistique: {
      ...head('logistique'), vehicule: n.needs.vehicule, suggestedVehicule: n.suggestion.vehicule,
      items: mats.map((m) => ({ id: m.id, name: m.name, unit: m.unit, stock: m.stock_quantity, suggested: suggested[m.name] ?? 0, quantity: untouched ? (suggested[m.name] ?? 0) : (itemNeeds[m.id] ?? 0) })),
    },
    cuisine: { ...head('cuisine'), readyTime: readyTimeOf(db, e), suggestedReadyTime: suggestReadyTime(e.start_time, loadSettings(db).kitchen_lead_minutes) },
  }
}

export function validateProposal(db: Db, eventId: string, d: ProposalDomain, readyTime: string | null, user: SessionUser): void {
  const before = proposalStatuses(db, eventId)[d]
  db.prepare(
    `INSERT INTO event_proposals (event_id, domain, status, ready_time, validated_by, validated_at) VALUES (?,?,'validee',?,?,?)
     ON CONFLICT (event_id, domain) DO UPDATE SET status = 'validee', ready_time = excluded.ready_time, validated_by = excluded.validated_by, validated_at = excluded.validated_at`,
  ).run(eventId, d, readyTime, user.id, nowIso())
  audit(db, 'event_proposals', eventId, eventId, `proposition_${d}`, before, 'validee', user.id)
}

// 6.4 : seuls les éléments touchés sont à revalider.
export function reopenProposal(db: Db, eventId: string, d: ProposalDomain, userId: string): void {
  const info = db.prepare("UPDATE event_proposals SET status = 'a_revalider' WHERE event_id = ? AND domain = ? AND status = 'validee'").run(eventId, d)
  if (info.changes > 0) audit(db, 'event_proposals', eventId, eventId, `proposition_${d}`, 'validee', 'a_revalider', userId)
}

// ---------- Contrôles avant départ (6.7) ----------
const isAssignedAs = (db: Db, userId: string, eventId: string, ...roles: string[]): boolean =>
  roles.includes((db.prepare('SELECT role_on_event AS r FROM assignments WHERE event_id = ? AND user_id = ?').get(eventId, userId) as { r: string } | undefined)?.r ?? '')

export function canCheck(db: Db, list: ChecklistId, e: Pick<EventRow, 'id' | 'status'>, user: SessionUser): boolean {
  if (e.status !== 'commande' && e.status !== 'en_cours') return false
  if (user.role === 'admin_ceo' || user.role === 'responsable_evenementiel') return true
  if (list === 'logistique') return user.role === 'rh_logistique' || isAssignedAs(db, user.id, e.id, 'chauffeur', 'maitre_hotel')
  return user.role === 'responsable_cuisine' || isAssignedAs(db, user.id, e.id, 'cuisinier', 'maitre_hotel')
}

function checkSources(db: Db, list: ChecklistId, eventId: string): CheckSource[] {
  if (list === 'logistique') return db.prepare("SELECT i.id AS key, i.name AS label, n.quantity, i.unit FROM event_item_needs n JOIN critical_items i ON i.id = n.item_id WHERE n.event_id = ? AND i.kind = 'materiel' ORDER BY i.name").all(eventId) as CheckSource[]
  return db.prepare('SELECT l.id AS key, l.label, l.quantity, p.unit, p.category FROM quote_lines l JOIN products p ON p.id = l.product_id WHERE l.event_id = ? ORDER BY l.position, l.created_at').all(eventId) as CheckSource[]
}

export function checklistsOf(db: Db, e: Pick<EventRow, 'id' | 'status'>, user: SessionUser): Checklist[] {
  return CHECKLISTS.map((list) => {
    const marks = db.prepare("SELECT m.item_key AS key, m.quantity, u.first_name AS by FROM checklist_marks m LEFT JOIN users u ON u.id = m.checked_by WHERE m.event_id = ? AND m.list = ?").all(e.id, list) as { key: string; quantity: number; by: string | null }[]
    return buildChecklist(list, checkSources(db, list, e.id), marks, canCheck(db, list, e, user))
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

// ---------- Notes libres (6.4) ----------
export type NoteView = { id: string; text: string; author: string | null; reader: string; createdAt: string; readAt: string | null; mine: boolean }
export const notesOf = (db: Db, eventId: string, userId: string): NoteView[] =>
  (db.prepare(
    `SELECT n.id, n.body, n.created_at, n.read_at, n.reader_id, a.first_name || ' ' || a.last_name AS author, r.first_name || ' ' || r.last_name AS reader
     FROM event_notes n LEFT JOIN users a ON a.id = n.author_id JOIN users r ON r.id = n.reader_id WHERE n.event_id = ? ORDER BY n.read_at IS NOT NULL, n.created_at DESC`,
  ).all(eventId) as { id: string; body: string; created_at: string; read_at: string | null; reader_id: string; author: string | null; reader: string }[]).map((n) => ({ id: n.id, text: n.body, author: n.author, reader: n.reader, createdAt: n.created_at, readAt: n.read_at, mine: n.reader_id === userId }))

export function addNote(db: Db, e: EventRow, text: string, readerId: string, authorId: string): void {
  db.prepare('INSERT INTO event_notes (id, event_id, body, author_id, reader_id, created_at) VALUES (?,?,?,?,?,?)').run(newId(), e.id, text, authorId, readerId, nowIso())
  audit(db, 'event_notes', e.id, e.id, 'note', null, text, authorId)
  notify(db, [readerId], e.id, 'note', `Note à lire : ${e.reference} (${titleOf(db, e)})`, [text])
}

// ---------- Cuisine (5 et 6.2) ----------
export function dishesOf(db: Db, day: string): Dish[] {
  const rows = db
    .prepare(
      `SELECT l.product_id, l.quantity, p.name, p.unit, p.category, e.id AS event_id, e.start_time FROM quote_lines l
       JOIN products p ON p.id = l.product_id JOIN events e ON e.id = l.event_id WHERE e.event_date = ? AND e.status IN ('commande','en_cours')`,
    )
    .all(day) as { product_id: string; quantity: number; name: string; unit: string; category: string; event_id: string; start_time: string | null }[]
  const ready = new Map<string, string | null>()
  for (const r of rows) if (!ready.has(r.event_id)) ready.set(r.event_id, readyTimeOf(db, { id: r.event_id, start_time: r.start_time }))
  const needs: DishNeed[] = rows.map((r) => ({ productId: r.product_id, name: r.name, unit: r.unit, category: r.category, quantity: r.quantity, readyTime: ready.get(r.event_id) ?? null, eventId: r.event_id }))
  const marks = db.prepare('SELECT d.product_id AS productId, d.quantity, d.done_at AS at, u.first_name AS by FROM kitchen_done d LEFT JOIN users u ON u.id = d.done_by WHERE d.day = ?').all(day) as { productId: string; quantity: number; at: string; by: string | null }[]
  return groupDishes(needs, marks)
}

export function kitchenProgressOf(db: Db, e: Pick<EventRow, 'id' | 'event_date'>, dishes: readonly Dish[]): { done: number; total: number } {
  const ids = (db.prepare('SELECT DISTINCT l.product_id AS id, p.category FROM quote_lines l JOIN products p ON p.id = l.product_id WHERE l.event_id = ?').all(e.id) as { id: string; category: string }[]).filter((p) => isCooked(p.category)).map((p) => p.id)
  return { done: ids.filter((id) => dishes.find((d) => d.productId === id)?.status === 'fait').length, total: ids.length }
}
