// US6 : application d'une modification de commande (champs du dossier et lignes du devis), contrôles relancés,
// historique et notifications — le tout dans la même transaction. Aucun accès réseau, aucune règle d'affichage.

import { formatEuro } from '../src/domain/format.ts'
import { RESOURCE_KINDS, suggestNeeds, type ResourceNeeds } from '../src/domain/feasibility.ts'
import {
  describeFieldChanges,
  describeItemChange,
  describeLineChange,
  describeNeedChanges,
  modificationMode,
  textsFor,
  type Changeset,
  type DescribedChange,
  type FieldChanges,
  type ItemChange,
  type LineChange,
  type ModificationMode,
} from '../src/domain/modification.ts'
import { NON_PREPARED_CATEGORIES } from '../src/domain/purchasing.ts'
import { followMaterial } from '../src/domain/material.ts'
import { isValidLine } from '../src/domain/quote.ts'
import type { Db } from './db.ts'
import { newId, nowIso } from './db.ts'
import type { EventRow } from './eventData.ts'
import { titleOf } from './eventData.ts'
import { loadItemNeeds, loadNeeds } from './feasibility.ts'
import { notify, usersWithRole } from './notify.ts'
import { materials } from './ops.ts'
import { audit, auditDiff } from './repo.ts'
import { loadSettings } from './settings.ts'

export class ModificationError extends Error {
  status: number
  details: string[]
  constructor(status: number, message: string, details: string[] = []) {
    super(message)
    this.status = status
    this.details = details
  }
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

type LineRow = { id: string; event_id: string; product_id: string; label: string; quantity: number; unit_price_cents: number; min_price_cents: number }
const lineRow = (db: Db, id: string) =>
  db
    .prepare(
      `SELECT l.id, l.event_id, l.product_id, l.label, l.quantity, COALESCE(p.unit_price_cents, 0) AS unit_price_cents, COALESCE(p.min_price_cents, 0) AS min_price_cents
       FROM quote_lines l LEFT JOIN quote_line_prices p ON p.quote_line_id = l.id WHERE l.id = ?`,
    )
    .get(id) as LineRow | undefined

// Valide la forme du corps de requête. Lève ModificationError (422) avec un message qui dit quoi faire.
export function parseChangeset(db: Db, e: EventRow, body: unknown): Changeset {
  const b = (body ?? {}) as { fields?: Record<string, unknown>; lines?: Record<string, unknown>[]; needs?: Record<string, unknown>; items?: Record<string, unknown>[] }
  const fields: FieldChanges = {}
  if (b.fields) {
    if (b.fields.guestCount !== undefined) {
      const n = Number(b.fields.guestCount)
      if (!Number.isInteger(n) || n <= 0) throw new ModificationError(422, 'Le nombre de personnes doit être un nombre entier supérieur à 0.')
      fields.guestCount = n
    }
    for (const k of ['startTime', 'endTime'] as const) {
      if (b.fields[k] !== undefined) {
        if (typeof b.fields[k] !== 'string' || !TIME.test(b.fields[k] as string)) throw new ModificationError(422, 'Les heures doivent être au format HH:MM.')
        fields[k] = b.fields[k] as string
      }
    }
    if (b.fields.location !== undefined) {
      const loc = typeof b.fields.location === 'string' ? b.fields.location.trim() : ''
      if (!loc) throw new ModificationError(422, 'Le lieu ne peut pas être vide.')
      fields.location = loc
    }
    if (b.fields.onsiteContact !== undefined) fields.onsiteContact = typeof b.fields.onsiteContact === 'string' ? b.fields.onsiteContact.trim().slice(0, 200) : ''
  }
  const lines: LineChange[] = []
  for (const raw of b.lines ?? []) {
    const op = raw.op
    if (op === 'update' || op === 'remove') {
      const l = lineRow(db, String(raw.lineId))
      if (!l || l.event_id !== e.id) throw new ModificationError(422, 'Une des lignes à modifier n’appartient pas à ce dossier.')
      if (op === 'remove') lines.push({ op, lineId: l.id })
      else {
        const quantity = raw.quantity === undefined ? undefined : Number(raw.quantity)
        const unitPrice = raw.unitPrice === undefined ? undefined : Number(raw.unitPrice)
        if (!isValidLine({ quantity: quantity ?? l.quantity, unitPrice: unitPrice ?? l.unit_price_cents / 100 })) throw new ModificationError(422, 'Indiquez une quantité supérieure à 0 et un prix unitaire de 0 € ou plus.')
        lines.push({ op, lineId: l.id, quantity, unitPrice })
      }
    } else if (op === 'add') {
      if (!db.prepare('SELECT 1 FROM products WHERE id = ?').get(String(raw.productId))) throw new ModificationError(422, 'Choisissez un produit du catalogue pour la nouvelle ligne.')
      const quantity = Number(raw.quantity)
      const unitPrice = Number(raw.unitPrice)
      if (!isValidLine({ quantity, unitPrice })) throw new ModificationError(422, 'Indiquez une quantité supérieure à 0 et un prix unitaire de 0 € ou plus.')
      lines.push({ op, productId: String(raw.productId), quantity, unitPrice })
    } else throw new ModificationError(422, 'Modification de ligne inconnue.')
  }
  // Besoins en ressources : personnel et véhicules (nombres), matériel (nouvelle quantité par article).
  const needs: Partial<ResourceNeeds> = {}
  for (const k of RESOURCE_KINDS) {
    if (b.needs?.[k] === undefined) continue
    const n = Number(b.needs[k])
    if (!Number.isInteger(n) || n < 0 || n > 200) throw new ModificationError(422, 'Les besoins doivent être des nombres entiers entre 0 et 200.')
    needs[k] = n
  }
  const items: ItemChange[] = []
  for (const raw of b.items ?? []) {
    const quantity = Number(raw.quantity)
    if (!db.prepare('SELECT 1 FROM critical_items WHERE id = ?').get(String(raw.itemId))) throw new ModificationError(422, 'Choisissez un article de la liste.')
    if (!Number.isFinite(quantity) || quantity < 0 || quantity > 10000) throw new ModificationError(422, 'Indiquez une quantité valide pour chaque article.')
    items.push({ itemId: String(raw.itemId), quantity })
  }
  if (Object.keys(fields).length === 0 && lines.length === 0 && Object.keys(needs).length === 0 && items.length === 0) throw new ModificationError(422, 'Aucune modification à enregistrer : changez au moins une valeur.')
  return { fields, lines, needs, items }
}

// Ajouter des couverts : les plats comptés « un par personne » suivent le nouveau nombre, sauf ceux déjà modifiés à la main.
function withFollowingLines(db: Db, e: EventRow, cs: Changeset): LineChange[] {
  const guests = cs.fields?.guestCount
  const explicit = cs.lines ?? []
  if (guests === undefined || guests === e.guest_count) return explicit
  const touched = new Set(explicit.map((c) => (c.op === 'add' ? '' : c.lineId)))
  const rows = db.prepare('SELECT l.id, p.category FROM quote_lines l JOIN products p ON p.id = l.product_id WHERE l.event_id = ? AND l.quantity = ? ORDER BY l.position').all(e.id, e.guest_count) as { id: string; category: string }[]
  return [...explicit, ...rows.filter((l) => !touched.has(l.id) && !NON_PREPARED_CATEGORIES.includes(l.category)).map((l) => ({ op: 'update' as const, lineId: l.id, quantity: guests }))]
}

// Matériel après la modification : quantités qui suivaient la règle (une chaise par personne…) puis quantités demandées.
function itemsAfter(db: Db, e: EventRow, cs: Changeset): { id: string; name: string; before: number; after: number }[] {
  const all = materials(db)
  const before = loadItemNeeds(db, e.id)
  const byName = Object.fromEntries(all.filter((m) => before[m.id]).map((m) => [m.name, before[m.id]]))
  const followed = cs.fields?.guestCount === undefined ? byName : followMaterial(byName, e.service_type, e.guest_count ?? 0, cs.fields.guestCount)
  return all
    .map((m) => ({ id: m.id, name: m.name, before: before[m.id] ?? 0, after: (cs.items ?? []).find((i) => i.itemId === m.id)?.quantity ?? followed[m.name] ?? 0 }))
    .filter((m) => m.before !== m.after)
}

// Calcule ce qui change réellement (sans rien écrire) : sert à décrire une demande et à ignorer les valeurs identiques.
export function describeChangeset(db: Db, e: EventRow, cs: Changeset): DescribedChange[] {
  const out: DescribedChange[] = describeFieldChanges(
    { guestCount: e.guest_count, startTime: e.start_time, endTime: e.end_time, location: e.location, onsiteContact: e.onsite_contact },
    cs.fields ?? {},
  )
  for (const c of withFollowingLines(db, e, cs)) {
    if (c.op === 'add') {
      const p = db.prepare('SELECT name FROM products WHERE id = ?').get(c.productId) as { name: string }
      const d = describeLineChange(null, { label: p.name, quantity: c.quantity, unitPrice: c.unitPrice })
      if (d) out.push(d)
    } else {
      const l = lineRow(db, c.lineId)!
      const before = { label: l.label, quantity: l.quantity, unitPrice: l.unit_price_cents / 100 }
      const d = c.op === 'remove' ? describeLineChange(before, null) : describeLineChange(before, { label: l.label, quantity: c.quantity ?? before.quantity, unitPrice: c.unitPrice ?? before.unitPrice })
      if (d) out.push(d)
    }
  }
  for (const i of itemsAfter(db, e, cs)) {
    const d = describeItemChange(i.name, i.before, i.after)
    if (d) out.push(d)
  }
  const n = nextNeeds(db, e, cs)
  if (n) out.push(...describeNeedChanges(n.before, n.after))
  return out
}

// Besoins après la modification : ceux demandés, sinon recalculés si le nombre de personnes change (sauf ceux fixés à la main).
function nextNeeds(db: Db, e: EventRow, cs: Changeset): { before: ResourceNeeds; after: ResourceNeeds; asked: boolean } | null {
  const guests = cs.fields?.guestCount
  const n = loadNeeds(db, e)
  const asked = Object.keys(cs.needs ?? {}).length > 0
  const follows = guests !== undefined && guests !== e.guest_count && !n.customized
  if (!asked && !follows) return null
  const after = { ...(follows ? suggestNeeds(guests, e.service_type) : n.needs), ...cs.needs }
  return { before: n.needs, after, asked }
}

// 6.3 : comment cette modification s'applique-t-elle pour cet utilisateur ? Un prix sous le minimum demande toujours l'accord du CEO.
export const planModification = (db: Db, cs: Changeset, role: string, hoursBefore: number): ModificationMode =>
  modificationMode(role, hoursBefore, loadSettings(db).modification_deadline_hours, checkTouchedLines(db, cs, true).belowMin.length > 0)

// US6-4 : contrôles relancés sur les éléments modifiés. Prix minimum : bloquant (sauf dérogation motivée de admin_ceo).
export function checkTouchedLines(db: Db, cs: Changeset, allowBelowMinWithReason: boolean): { belowMin: string[] } {
  const belowMin: string[] = []
  for (const c of cs.lines ?? []) {
    if (c.op === 'remove') continue
    let label: string, cents: number, min: number
    if (c.op === 'add') {
      const p = db.prepare('SELECT p.name, pp.min_price_cents FROM products p LEFT JOIN product_prices pp ON pp.product_id = p.id WHERE p.id = ?').get(c.productId) as { name: string; min_price_cents: number | null }
      label = p.name; cents = Math.round(c.unitPrice * 100); min = p.min_price_cents ?? 0
    } else {
      const l = lineRow(db, c.lineId)!
      if (c.unitPrice === undefined || Math.round(c.unitPrice * 100) === l.unit_price_cents) continue // prix inchangé : rien à recontrôler
      label = l.label; cents = Math.round(c.unitPrice * 100); min = l.min_price_cents
    }
    if (cents < min) belowMin.push(`${label} : ${formatEuro(cents / 100)} au lieu d’un minimum de ${formatEuro(min / 100)}`)
  }
  if (belowMin.length > 0 && !allowBelowMinWithReason) {
    throw new ModificationError(422, 'Un prix est inférieur au prix minimum : indiquez le motif de la dérogation pour l’accepter.', belowMin)
  }
  return { belowMin }
}

// Écrit la modification, l'historique, la synchronisation des besoins et les notifications (une transaction).
export function applyChangeset(db: Db, e: EventRow, cs: Changeset, actorId: string, opts: { priceOverrideReason?: string | null } = {}): { changes: DescribedChange[]; notified: number } {
  const described = describeChangeset(db, e, cs)
  if (described.length === 0) throw new ModificationError(422, 'Ces valeurs sont déjà celles du dossier : aucune modification à enregistrer.')
  const touched = checkTouchedLines(db, cs, Boolean(opts.priceOverrideReason))
  const remaining = (db.prepare('SELECT COUNT(*) AS n FROM quote_lines WHERE event_id = ?').get(e.id) as { n: number }).n
    - (cs.lines ?? []).filter((c) => c.op === 'remove').length + (cs.lines ?? []).filter((c) => c.op === 'add').length
  if (remaining <= 0) throw new ModificationError(422, 'Le devis ne peut pas devenir vide : gardez au moins une ligne.')

  const followed = withFollowingLines(db, e, cs)
  const items = itemsAfter(db, e, cs)
  const needs = nextNeeds(db, e, cs)

  let notified = 0
  db.transaction(() => {
    const now = nowIso()
    // --- champs du dossier (les horaires n'existent QU'ici : planning, fiche et devis les lisent) ---
    const f = cs.fields ?? {}
    if (Object.keys(f).length > 0) {
      const after = {
        guest_count: f.guestCount ?? e.guest_count,
        start_time: f.startTime ?? e.start_time,
        end_time: f.endTime ?? e.end_time,
        location: f.location ?? e.location,
        onsite_contact: f.onsiteContact === undefined ? e.onsite_contact : f.onsiteContact || null,
      }
      db.prepare('UPDATE events SET guest_count = @guest_count, start_time = @start_time, end_time = @end_time, location = @location, onsite_contact = @onsite_contact, updated_at = @now WHERE id = @id').run({ ...after, now, id: e.id })
      auditDiff(db, 'events', e.id, e.id, { ...e } as never, after, actorId)
    }
    // --- lignes du devis ---
    for (const c of followed) {
      if (c.op === 'add') {
        const id = newId()
        const p = db.prepare('SELECT name FROM products WHERE id = ?').get(c.productId) as { name: string }
        const position = (db.prepare('SELECT COUNT(*) AS n FROM quote_lines WHERE event_id = ?').get(e.id) as { n: number }).n
        db.prepare('INSERT INTO quote_lines (id, event_id, product_id, label, quantity, position, created_at) VALUES (?,?,?,?,?,?,?)').run(id, e.id, c.productId, p.name, c.quantity, position, now)
        db.prepare('INSERT INTO quote_line_prices (quote_line_id, unit_price_cents, min_price_cents) VALUES (?,?,(SELECT min_price_cents FROM product_prices WHERE product_id = ?))').run(id, Math.round(c.unitPrice * 100), c.productId)
        audit(db, 'quote_lines', id, e.id, '(création)', null, p.name, actorId)
        audit(db, 'quote_line_prices', id, e.id, 'unit_price', null, c.unitPrice, actorId)
        grantIfBelowMin(db, e.id, id, Math.round(c.unitPrice * 100), actorId, opts.priceOverrideReason, now)
      } else if (c.op === 'remove') {
        const l = lineRow(db, c.lineId)!
        db.prepare('DELETE FROM quote_lines WHERE id = ?').run(l.id)
        audit(db, 'quote_lines', l.id, e.id, '(suppression)', l.label, null, actorId)
      } else {
        const l = lineRow(db, c.lineId)!
        const q = c.quantity ?? l.quantity
        const cents = c.unitPrice === undefined ? l.unit_price_cents : Math.round(c.unitPrice * 100)
        db.prepare('UPDATE quote_lines SET quantity = ? WHERE id = ?').run(q, l.id)
        db.prepare('UPDATE quote_line_prices SET unit_price_cents = ? WHERE quote_line_id = ?').run(cents, l.id)
        audit(db, 'quote_lines', l.id, e.id, 'quantity', l.quantity, q, actorId)
        audit(db, 'quote_line_prices', l.id, e.id, 'unit_price', l.unit_price_cents / 100, cents / 100, actorId)
        if (cents !== l.unit_price_cents) {
          // US4B-3 : une dérogation porte sur un prix précis ; si le prix change, elle tombe.
          const o = db.prepare("SELECT id, status FROM price_overrides WHERE quote_line_id = ? AND status IN ('demandee','accordee')").all(l.id) as { id: string; status: string }[]
          for (const x of o) {
            db.prepare("UPDATE price_overrides SET status = 'tombee' WHERE id = ?").run(x.id)
            audit(db, 'price_overrides', x.id, e.id, 'derogation', x.status === 'accordee' ? 'accordée' : 'demandée', 'tombée : le prix de la ligne a changé', actorId)
          }
          grantIfBelowMin(db, e.id, l.id, cents, actorId, opts.priceOverrideReason, now)
        }
      }
    }
    // --- besoins et matériel ---
    if (needs) {
      const n = needs.after
      db.prepare('INSERT INTO event_needs (event_id, serveur, chauffeur, vehicule, customized, updated_by, updated_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT (event_id) DO UPDATE SET serveur=excluded.serveur, chauffeur=excluded.chauffeur, vehicule=excluded.vehicule, customized=MAX(customized, excluded.customized), updated_by=excluded.updated_by, updated_at=excluded.updated_at').run(e.id, n.serveur, n.chauffeur, n.vehicule, needs.asked ? 1 : 0, actorId, now)
      for (const k of RESOURCE_KINDS) audit(db, 'event_needs', e.id, e.id, `besoin_${k}`, needs.before[k], n[k], actorId)
    }
    for (const i of items) {
      db.prepare('DELETE FROM event_item_needs WHERE event_id = ? AND item_id = ?').run(e.id, i.id)
      if (i.after > 0) db.prepare('INSERT INTO event_item_needs (event_id, item_id, quantity) VALUES (?,?,?)').run(e.id, i.id, i.after)
      audit(db, 'event_item_needs', e.id, e.id, `article_${i.name}`, i.before, i.after, actorId)
    }
    if (touched.belowMin.length > 0) audit(db, 'price_overrides', e.id, e.id, 'derogation', null, `accordée après validation : ${touched.belowMin.join(' ; ')} — motif : ${opts.priceOverrideReason}`, actorId)

    // --- seules les équipes concernées sont prévenues. Les listes de départ se revérifient seules : la quantité a changé. ---
    const title = `Modification de ${e.reference} (${titleOf(db, e)})`
    const assigned = (maitres: boolean) =>
      (db.prepare(`SELECT DISTINCT user_id FROM assignments WHERE event_id = ? AND user_id IS NOT NULL AND role_on_event ${maitres ? '=' : '<>'} 'maitre_hotel'`).all(e.id) as { user_id: string }[]).map((r) => r.user_id)
    const send = (users: string[], lines: string[]) => {
      const to = users.filter((u) => u !== actorId)
      if (lines.length > 0) { notify(db, to, e.id, 'modification', title, lines); notified += to.length }
    }
    send(usersWithRole(db, 'responsable_cuisine'), textsFor(described, 'cuisine'))
    send(usersWithRole(db, 'rh_logistique'), textsFor(described, 'rh', 'logistique'))
    send(assigned(false), textsFor(described, 'terrain'))
    send(assigned(true), textsFor(described, 'terrain', 'service'))
    send(usersWithRole(db, 'responsable_evenementiel'), textsFor(described, 'cuisine', 'rh', 'logistique', 'terrain', 'service'))
  })()
  return { changes: described, notified }
}

function grantIfBelowMin(db: Db, eventId: string, lineId: string, cents: number, actorId: string, reason: string | null | undefined, now: string) {
  const min = lineRow(db, lineId)!.min_price_cents
  if (cents >= min || !reason) return
  db.prepare("INSERT INTO price_overrides (id, event_id, quote_line_id, status, price_cents, min_price_cents, requested_by, requested_at, approved_by, approved_at, reason) VALUES (?,?,?,'accordee',?,?,?,?,?,?,?)").run(newId(), eventId, lineId, cents, min, actorId, now, actorId, now, reason)
}
