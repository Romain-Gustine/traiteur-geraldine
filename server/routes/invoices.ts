import { Router } from 'express'
import { computeInvoice, isValidVatRate, toWinbooksCsv, type ExportableInvoice } from '../../src/domain/invoice.ts'
import { BILLING, requireRole } from '../auth.ts'
import type { Db } from '../db.ts'
import { nowIso } from '../db.ts'
import { getEvent, titleOf, type EventRow } from '../eventData.ts'
import { invoiceTotalsOf, type InvoiceRow } from '../invoicing.ts'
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

  // 6.5 : la facturation sait seulement que le rapport est reçu, jamais ce qu'il contient.
  const reportReceived = (eventId: string) => Boolean(db.prepare("SELECT 1 FROM event_reports WHERE event_id = ? AND status = 'envoye'").get(eventId))

  // 6.3 : « Dossiers à facturer » = factures générées à la clôture, pas encore transmises au client. La plus ancienne d'abord.
  r.get('/to-invoice', (_req, res) => {
    const rows = db.prepare('SELECT i.*, e.reference, e.event_date, e.guest_count, e.service_type, e.client_id FROM invoices i JOIN events e ON e.id = i.event_id WHERE i.sent_at IS NULL ORDER BY e.event_date').all() as (InvoiceRow & Pick<EventRow, 'reference' | 'event_date' | 'guest_count' | 'service_type' | 'client_id'>)[]
    res.json(rows.map((i) => ({ eventId: i.event_id, number: i.number, reference: i.reference, title: titleOf(db, i), customer: i.customer, eventDate: i.event_date, guestCount: i.guest_count, totalIncl: eur(i.total_incl_cents), reportReceived: reportReceived(i.event_id) })))
  })

  r.get('/issued', (_req, res) => {
    const rows = db.prepare('SELECT i.*, e.reference FROM invoices i JOIN events e ON e.id = i.event_id WHERE i.sent_at IS NOT NULL ORDER BY i.issued_on DESC, i.number DESC LIMIT 200').all() as (InvoiceRow & { reference: string })[]
    res.json(rows.map((i) => ({ id: i.id, eventId: i.event_id, number: i.number, reference: i.reference, customer: i.customer, issuedOn: i.issued_on, totalIncl: eur(i.total_incl_cents), exported: i.exported_at !== null })))
  })

  // Facture d'un dossier : copie figée au moment de la clôture (détail, TVA, total TTC).
  r.get('/event/:eventId', (req, res) => {
    const e = getEvent(db, req.params.eventId)
    const inv = db.prepare('SELECT * FROM invoices WHERE event_id = ?').get(req.params.eventId) as InvoiceRow | undefined
    if (!e || !inv) return void res.status(404).json({ error: 'La facture est générée automatiquement à la clôture du dossier.' })
    const totals = invoiceTotalsOf(db, inv.id)
    const client = e.client_id ? (db.prepare('SELECT first_name, last_name, company, email, phone FROM clients WHERE id = ?').get(e.client_id) as { first_name: string; last_name: string; company: string | null; email: string | null; phone: string | null }) : null
    res.json({
      id: inv.id,
      number: inv.number,
      issuedOn: inv.issued_on,
      sentAt: inv.sent_at,
      event: { id: e.id, reference: e.reference, title: titleOf(db, e), eventDate: e.event_date, location: e.location, guestCount: e.guest_count },
      customer: client ? { name: `${client.first_name} ${client.last_name}`, company: client.company, email: client.email, phone: client.phone } : null,
      ...totalsView(totals),
      reportReceived: reportReceived(e.id),
    })
  })

  // La facturation indique que la facture est transmise au client : le dossier quitte « à facturer ».
  r.post('/event/:eventId/sent', (req, res) => {
    const inv = db.prepare('SELECT * FROM invoices WHERE event_id = ?').get(req.params.eventId) as InvoiceRow | undefined
    if (!inv) return void res.status(404).json({ error: 'Facture introuvable : elle est générée à la clôture du dossier.' })
    if (inv.sent_at) return void res.status(409).json({ error: 'Cette facture est déjà transmise.' })
    db.transaction(() => {
      db.prepare('UPDATE invoices SET sent_at = ? WHERE id = ?').run(nowIso(), inv.id)
      audit(db, 'invoices', inv.id, inv.event_id, 'facturation', `générée : ${inv.number}`, 'transmise au client', req.user!.id)
    })()
    res.json({ number: inv.number })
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
