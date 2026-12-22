// US8 : lecture des lignes finales d'un dossier, calcul de la facture, émission avec numéro de séquence annuelle.
// Les montants ne sortent que par les routes réservées à facturation et admin_ceo (server/routes/invoices.ts).

import { computeInvoice, formatInvoiceNumber, type InvoiceLineInput, type InvoiceTotals } from '../src/domain/invoice.ts'
import { TIME_ZONE, todayIso } from '../src/domain/format.ts'
import type { Db } from './db.ts'
import { newId, nowIso } from './db.ts'
import { audit } from './repo.ts'

export const vatMap = (db: Db): Record<string, number> =>
  Object.fromEntries((db.prepare('SELECT category, rate_percent FROM vat_rates').all() as { category: string; rate_percent: number }[]).map((r) => [r.category, r.rate_percent]))

// Quantités et prix FINAUX du devis (après les modifications de la story US6), sans aucune ressaisie.
export function eventInvoiceLines(db: Db, eventId: string): InvoiceLineInput[] {
  return (
    db
      .prepare(
        `SELECT l.label, p.category, l.quantity, COALESCE(lp.unit_price_cents, 0) AS unit_price_cents
         FROM quote_lines l JOIN products p ON p.id = l.product_id LEFT JOIN quote_line_prices lp ON lp.quote_line_id = l.id
         WHERE l.event_id = ? ORDER BY l.position, l.created_at`,
      )
      .all(eventId) as { label: string; category: string; quantity: number; unit_price_cents: number }[]
  ).map((r) => ({ label: r.label, category: r.category, quantity: r.quantity, unitPriceCents: r.unit_price_cents }))
}

export function customerOf(db: Db, clientId: string | null): string {
  if (!clientId) return 'Client inconnu'
  const c = db.prepare('SELECT first_name, last_name, company FROM clients WHERE id = ?').get(clientId) as { first_name: string; last_name: string; company: string | null } | undefined
  return c ? (c.company ?? `${c.first_name} ${c.last_name}`) : 'Client inconnu'
}

export function nextInvoiceNumber(db: Db, now: Date = new Date()): string {
  const year = Number(new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric' }).format(now))
  db.prepare('INSERT INTO invoice_counters (year, last_value) VALUES (?, 1) ON CONFLICT (year) DO UPDATE SET last_value = last_value + 1').run(year)
  return formatInvoiceNumber(year, (db.prepare('SELECT last_value FROM invoice_counters WHERE year = ?').get(year) as { last_value: number }).last_value)
}

export type InvoiceRow = { id: string; event_id: string; number: string; issued_on: string; created_at: string; customer: string; total_excl_cents: number; total_vat_cents: number; total_incl_cents: number; sent_at: string | null; exported_at: string | null }

// 6.3 : génère la facture d'un dossier au moment de sa clôture : numéro attribué ICI (jamais par le navigateur), lignes copiées, historique écrit
// dans la même transaction. Renvoie null si le dossier est déjà facturé.
export function issueInvoice(db: Db, event: { id: string; reference: string; client_id: string | null }, userId: string | null, issuedOn: string = todayIso()): InvoiceRow | null {
  return db.transaction(() => {
    if (db.prepare('SELECT 1 FROM invoices WHERE event_id = ?').get(event.id)) return null
    const totals = computeInvoice(eventInvoiceLines(db, event.id), vatMap(db))
    const id = newId()
    const number = nextInvoiceNumber(db)
    db.prepare('INSERT INTO invoices (id, event_id, number, issued_on, issued_by, created_at, customer, total_excl_cents, total_vat_cents, total_incl_cents) VALUES (?,?,?,?,?,?,?,?,?,?)').run(
      id, event.id, number, issuedOn, userId, nowIso(), customerOf(db, event.client_id), totals.totalExclCents, totals.totalVatCents, totals.totalInclCents,
    )
    totals.lines.forEach((l, i) =>
      db.prepare('INSERT INTO invoice_lines (id, invoice_id, position, label, category, quantity, unit_price_cents, vat_rate, total_cents) VALUES (?,?,?,?,?,?,?,?,?)').run(newId(), id, i, l.label, l.category, l.quantity, l.unitPriceCents, l.vatRate, l.totalCents),
    )
    audit(db, 'invoices', id, event.id, 'facturation', null, `générée : ${number}`, userId)
    return db.prepare('SELECT * FROM invoices WHERE id = ?').get(id) as InvoiceRow
  })()
}

export function invoiceTotalsOf(db: Db, invoiceId: string): InvoiceTotals & { lines: (InvoiceTotals['lines'][number] & { category: string })[] } {
  const rows = db.prepare('SELECT label, category, quantity, unit_price_cents FROM invoice_lines WHERE invoice_id = ? ORDER BY position').all(invoiceId) as { label: string; category: string; quantity: number; unit_price_cents: number }[]
  const vat = Object.fromEntries((db.prepare('SELECT DISTINCT category, vat_rate FROM invoice_lines WHERE invoice_id = ?').all(invoiceId) as { category: string; vat_rate: number }[]).map((r) => [r.category, r.vat_rate]))
  return computeInvoice(rows.map((r) => ({ label: r.label, category: r.category, quantity: r.quantity, unitPriceCents: r.unit_price_cents })), vat)
}
