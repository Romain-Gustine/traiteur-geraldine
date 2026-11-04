// US6 : application d'une modification de commande (champs du dossier et lignes du devis), contrôles relancés,
// historique et notifications — le tout dans la même transaction. Aucun accès réseau, aucune règle d'affichage.

import { formatEuro } from '../src/domain/format.ts'
import { suggestNeeds } from '../src/domain/feasibility.ts'
import {
  DEFAULT_DEADLINE_DAYS,
  describeFieldChanges,
  describeLineChange,
  splitForRecipients,
  type Changeset,
  type DescribedChange,
  type FieldChanges,
  type LineChange,
} from '../src/domain/modification.ts'
import { isValidLine } from '../src/domain/quote.ts'
import type { Db } from './db.ts'
import { newId, nowIso } from './db.ts'
import type { EventRow } from './eventData.ts'
import { titleOf } from './eventData.ts'
import { loadNeeds } from './feasibility.ts'
import { notify, usersWithRole } from './notify.ts'
import { audit, auditDiff } from './repo.ts'

export class ModificationError extends Error {
  status: number
  details: string[]
  constructor(status: number, message: string, details: string[] = []) {
    super(message)
    this.status = status
    this.details = details
  }
}

export function deadlineDays(db: Db): number {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'modification_deadline_days'").get() as { value: string } | undefined
  const n = Number(row?.value)
  return Number.isInteger(n) && n >= 0 ? n : DEFAULT_DEADLINE_DAYS
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

type LineRow = { id: string; event_id: string; product_id: string; label: string; quantity: number; unit_price_cents: number; min_price_cents: number }
const lineRow = (db: Db, id: string) =>
  db
    .prepare(
      `SELECT l.id, l.event_id, l.product_id, l.label, l.quantity, COALESCE(p.unit_price_cents, 0) AS unit_price_cents, COALESCE(pp.min_price_cents, 0) AS min_price_cents
       FROM quote_lines l LEFT JOIN quote_line_prices p ON p.quote_line_id = l.id LEFT JOIN product_prices pp ON pp.product_id = l.product_id WHERE l.id = ?`,
    )
    .get(id) as LineRow | undefined

// Valide la forme du corps de requête. Lève ModificationError (422) avec un message qui dit quoi faire.
export function parseChangeset(db: Db, e: EventRow, body: unknown): Changeset {
  const b = (body ?? {}) as { fields?: Record<string, unknown>; lines?: Record<string, unknown>[] }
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
  if (Object.keys(fields).length === 0 && lines.length === 0) throw new ModificationError(422, 'Aucune modification à enregistrer : changez au moins une valeur.')
  return { fields, lines }
}

// Calcule ce qui change réellement (sans rien écrire) : sert à décrire une demande et à ignorer les valeurs identiques.
export function describeChangeset(db: Db, e: EventRow, cs: Changeset): DescribedChange[] {
  const out: DescribedChange[] = describeFieldChanges(
    { guestCount: e.guest_count, startTime: e.start_time, endTime: e.end_time, location: e.location },
    cs.fields ?? {},
  )
  for (const c of cs.lines ?? []) {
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
  return out
}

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
    throw new ModificationError(422, 'Un prix est inférieur au prix minimum : relevez-le avant d’enregistrer.', belowMin.map((l) => `${l} — seul l’administrateur peut accorder une dérogation après la validation.`))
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
      }
      db.prepare('UPDATE events SET guest_count = @guest_count, start_time = @start_time, end_time = @end_time, location = @location, updated_at = @now WHERE id = @id').run({ ...after, now, id: e.id })
      auditDiff(db, 'events', e.id, e.id, { ...e } as never, after, actorId)
    }
    // --- lignes du devis ---
    for (const c of cs.lines ?? []) {
      if (c.op === 'add') {
        const id = newId()
        const p = db.prepare('SELECT name FROM products WHERE id = ?').get(c.productId) as { name: string }
        const position = (db.prepare('SELECT COUNT(*) AS n FROM quote_lines WHERE event_id = ?').get(e.id) as { n: number }).n
        db.prepare('INSERT INTO quote_lines (id, event_id, product_id, label, quantity, position, created_at) VALUES (?,?,?,?,?,?,?)').run(id, e.id, c.productId, p.name, c.quantity, position, now)
        db.prepare('INSERT INTO quote_line_prices (quote_line_id, unit_price_cents) VALUES (?,?)').run(id, Math.round(c.unitPrice * 100))
        audit(db, 'quote_lines', id, e.id, '(création)', null, p.name, actorId)
        audit(db, 'quote_line_prices', id, e.id, 'unit_price', null, c.unitPrice, actorId)
        grantIfBelowMin(db, e.id, id, c.productId, Math.round(c.unitPrice * 100), actorId, opts.priceOverrideReason, now)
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
          const o = db.prepare("SELECT id, status FROM price_overrides WHERE quote_line_id = ? AND status <> 'tombee'").all(l.id) as { id: string; status: string }[]
          for (const x of o) {
            db.prepare("UPDATE price_overrides SET status = 'tombee' WHERE id = ?").run(x.id)
            audit(db, 'price_overrides', x.id, e.id, 'derogation', x.status === 'accordee' ? 'accordée' : 'demandée', 'tombée : le prix de la ligne a changé', actorId)
          }
          grantIfBelowMin(db, e.id, l.id, l.product_id, cents, actorId, opts.priceOverrideReason, now)
        }
      }
    }
    // --- besoins : si personne ne les a modifiés à la main, ils suivent le nouveau nombre de personnes ---
    if (f.guestCount !== undefined && f.guestCount !== e.guest_count) {
      const n = loadNeeds(db, e)
      if (n.stored && !n.customized) {
        const next = suggestNeeds(f.guestCount, e.service_type)
        db.prepare('UPDATE event_needs SET serveur=?, cuisinier=?, chauffeur=?, vehicule=?, updated_by=?, updated_at=? WHERE event_id=?').run(next.serveur, next.cuisinier, next.chauffeur, next.vehicule, actorId, now, e.id)
        for (const k of ['serveur', 'cuisinier', 'chauffeur', 'vehicule'] as const) audit(db, 'event_needs', e.id, e.id, `besoin_${k}`, n.needs[k], next[k], actorId)
      }
    }
    if (touched.belowMin.length > 0) audit(db, 'price_overrides', e.id, e.id, 'derogation', null, `accordée après validation : ${touched.belowMin.join(' ; ')} — motif : ${opts.priceOverrideReason}`, actorId)

    // --- notifications : cuisine et RH reçoivent tout (hors prix) ; les affectés seulement horaire et lieu ---
    const { forOffice, forAssigned } = splitForRecipients(described)
    const office = usersWithRole(db, 'responsable_cuisine', 'rh_logistique').filter((u) => u !== actorId)
    const assigned = (db.prepare('SELECT DISTINCT user_id FROM assignments WHERE event_id = ? AND user_id IS NOT NULL').all(e.id) as { user_id: string }[]).map((r) => r.user_id).filter((u) => u !== actorId)
    const title = `Modification de ${e.reference} (${titleOf(db, e)})`
    if (forOffice.length > 0) { notify(db, office, e.id, 'modification', title, forOffice); notified += office.length }
    const assignedOnly = assigned.filter((u) => !office.includes(u))
    if (forAssigned.length > 0) { notify(db, assignedOnly, e.id, 'modification', title, forAssigned); notified += assignedOnly.length }
  })()
  return { changes: described, notified }
}

function grantIfBelowMin(db: Db, eventId: string, lineId: string, productId: string, cents: number, actorId: string, reason: string | null | undefined, now: string) {
  const min = (db.prepare('SELECT min_price_cents FROM product_prices WHERE product_id = ?').get(productId) as { min_price_cents: number } | undefined)?.min_price_cents ?? 0
  if (cents >= min || !reason) return
  db.prepare("INSERT INTO price_overrides (id, event_id, quote_line_id, status, price_cents, min_price_cents, requested_by, requested_at, approved_by, approved_at, reason) VALUES (?,?,?,'accordee',?,?,?,?,?,?,?)").run(newId(), eventId, lineId, cents, min, actorId, now, actorId, now, reason)
}
