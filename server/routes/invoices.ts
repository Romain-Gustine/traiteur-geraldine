import { Router } from 'express'
import { computeInvoice, isValidVatRate, toWinbooksCsv, type ExportableInvoice } from '../../src/domain/invoice.ts'
import { BILLING, requireRole } from '../auth.ts'
import type { Db } from '../db.ts'
import { nowIso } from '../db.ts'
import { getEvent, titleOf, type EventRow } from '../eventData.ts'
import { customerOf, eventInvoiceLines, invoiceTotalsOf, issueInvoice, vatMap, type InvoiceRow } from '../invoicing.ts'
import { audit } from '../repo.ts'

const eur = (cents: number) => cents / 100

// US8 : facturation. LES SEULES routes (avec le dossier complet du commercial) qui renvoient des montants de facture :
// réservées à facturation et admin_ceo. Tout autre rôle reçoit 403.
export function invoiceRoutes(db: Db) {
  const r = Router()
  r.use(requireRole(...BILLING))

  const totalsView = (t: ReturnType<typeof computeInvoice>) => ({
    lines: t.lines.map((l) => ({ label: l.label, category: l.category, quantity: l.quantity, unitPrice: eur(l.unitPriceCents), vatRate: l.vatRate, total: eur(l.totalCents) })),
    vat: t.vat.map((v) => ({ rate: v.rate, base: eur(v.baseCents), vat: eur(v.vatCents) })),
    totalExcl: eur(t.totalExclCents), totalVat: eur(t.totalVatCents), totalIncl: eur(t.totalInclCents),
  })

  // US2 : rapport d'événement envoyé, consultable depuis la facture avant l'émission (branché par la story US2).
  const reportOf = (eventId: string): unknown => {
    const row = db
      .prepare("SELECT r.id, r.status, r.course, r.incidents, r.client_remarks, r.gaps, r.sent_at, u.first_name || ' ' || u.last_name AS author FROM event_reports r JOIN users u ON u.id = r.author_id WHERE r.event_id = ? AND r.status = 'envoye'")
      .get(eventId) as { id: string; status: string; course: string | null; incidents: string | null; client_remarks: string | null; gaps: string | null; sent_at: string | null; author: string } | undefined
    return row ? { id: row.id, course: row.course, incidents: row.incidents, clientRemarks: row.client_remarks, gaps: row.gaps, sentAt: row.sent_at, author: row.author } : null
  }

  // Liste « À facturer » : tous les dossiers Clôturé non facturés, du plus ancien au plus récent.
  r.get('/to-invoice', (_req, res) => {
    const rows = db
      .prepare("SELECT e.* FROM events e WHERE e.status = 'cloture' AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.event_id = e.id) ORDER BY e.event_date, e.created_at")
      .all() as EventRow[]
    const vat = vatMap(db)
    res.json(
      rows.map((e) => ({
        eventId: e.id, reference: e.reference, title: titleOf(db, e), customer: customerOf(db, e.client_id), eventDate: e.event_date, guestCount: e.guest_count, closedAt: e.updated_at,
        totalIncl: eur(computeInvoice(eventInvoiceLines(db, e.id), vat).totalInclCents),
        reportSent: Boolean(reportOf(e.id)),
      })),
    )
  })

  r.get('/issued', (_req, res) => {
    const rows = db.prepare('SELECT i.*, e.reference FROM invoices i JOIN events e ON e.id = i.event_id ORDER BY i.issued_on DESC, i.number DESC LIMIT 200').all() as (InvoiceRow & { reference: string })[]
    res.json(rows.map((i) => ({ id: i.id, eventId: i.event_id, number: i.number, reference: i.reference, customer: i.customer, issuedOn: i.issued_on, totalIncl: eur(i.total_incl_cents), exported: i.exported_at !== null })))
  })

  // Facture d'un dossier : émise (copie figée) ou aperçu calculé sur les quantités et prix finaux.
  r.get('/event/:eventId', (req, res) => {
    const e = getEvent(db, req.params.eventId)
    if (!e || e.status !== 'cloture') return void res.status(404).json({ error: 'Seul un dossier clôturé a une facture.' })
    const inv = db.prepare('SELECT * FROM invoices WHERE event_id = ?').get(e.id) as InvoiceRow | undefined
    const totals = inv ? invoiceTotalsOf(db, inv.id) : computeInvoice(eventInvoiceLines(db, e.id), vatMap(db))
    const client = e.client_id ? (db.prepare('SELECT first_name, last_name, company, email, phone FROM clients WHERE id = ?').get(e.client_id) as { first_name: string; last_name: string; company: string | null; email: string | null; phone: string | null }) : null
    res.json({
      issued: Boolean(inv),
      number: inv?.number ?? null,
      issuedOn: inv?.issued_on ?? null,
      event: { id: e.id, reference: e.reference, title: titleOf(db, e), eventDate: e.event_date, location: e.location, guestCount: e.guest_count },
      customer: client ? { name: `${client.first_name} ${client.last_name}`, company: client.company, email: client.email, phone: client.phone } : null,
      ...totalsView(totals),
      report: reportOf(e.id),
    })
  })

  // « Marquer comme facturé » : numéro attribué par le serveur, lignes figées, historique écrit dans la même transaction.
  r.post('/event/:eventId/issue', (req, res) => {
    const e = getEvent(db, req.params.eventId)
    if (!e || e.status !== 'cloture') return void res.status(409).json({ error: 'Seul un dossier clôturé peut être facturé.' })
    const inv = issueInvoice(db, e, req.user!.id)
    if (!inv) return void res.status(409).json({ error: 'Ce dossier est déjà facturé.' })
    res.status(201).json({ id: inv.id, number: inv.number, issuedOn: inv.issued_on })
  })

  // ----- TVA par catégorie (configurable) -----
  r.get('/vat', (_req, res) => {
    res.json((db.prepare('SELECT category, rate_percent FROM vat_rates ORDER BY category').all() as { category: string; rate_percent: number }[]).map((v) => ({ category: v.category, rate: v.rate_percent })))
  })
  r.put('/vat/:category', (req, res) => {
    const category = String(req.params.category)
    const rate = Number(req.body?.rate)
    if (!isValidVatRate(rate)) return void res.status(422).json({ error: 'Indiquez un taux de TVA entre 0 et 100 %.' })
    const before = db.prepare('SELECT rate_percent FROM vat_rates WHERE category = ?').get(category) as { rate_percent: number } | undefined
    if (!before) return void res.status(404).json({ error: 'Catégorie inconnue.' })
    db.transaction(() => {
      db.prepare('UPDATE vat_rates SET rate_percent = ? WHERE category = ?').run(rate, category)
      audit(db, 'vat_rates', category, null, 'tva', before.rate_percent, rate, req.user!.id)
    })()
    res.json({ category, rate })
  })

  // ----- Exports CSV de type Winbooks (fictif) -----
  const exportable = (rows: InvoiceRow[]): ExportableInvoice[] => rows.map((i) => ({ number: i.number, issuedOn: i.issued_on, customer: i.customer, totals: invoiceTotalsOf(db, i.id) }))
  const sendCsv = (res: import('express').Response, name: string, rows: InvoiceRow[]) => {
    db.transaction(() => rows.forEach((i) => db.prepare('UPDATE invoices SET exported_at = ? WHERE id = ?').run(nowIso(), i.id)))()
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`)
    res.send('﻿' + toWinbooksCsv(exportable(rows)))
  }
  // Toutes les factures pas encore exportées (ou toutes avec ?all=1).
  r.get('/export.csv', (req, res) => {
    const all = req.query.all === '1'
    const rows = db.prepare(`SELECT * FROM invoices ${all ? '' : 'WHERE exported_at IS NULL'} ORDER BY number`).all() as InvoiceRow[]
    sendCsv(res, 'factures-winbooks.csv', rows)
  })
  r.get('/:id/csv', (req, res) => {
    const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(req.params.id) as InvoiceRow | undefined
    if (!inv) return void res.status(404).json({ error: 'Facture introuvable.' })
    sendCsv(res, `${inv.number}.csv`, [inv])
  })

  return r
}
