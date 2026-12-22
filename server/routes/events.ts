import { Router } from 'express'
import { checkPrepareQuote } from '../../src/domain/eventRules.ts'
import { formatDate, formatEuro, nowLocal, todayIso } from '../../src/domain/format.ts'
import { explainMode, hoursBeforeEvent, modificationMode } from '../../src/domain/modification.ts'
import { RESOURCE_KINDS, type ResourceNeeds } from '../../src/domain/feasibility.ts'
import { FEASIBILITY_CHECK_ID, validateOrder, type OrderContext } from '../../src/domain/orderValidation.ts'
import { isBelowMin, isBlockingStatus, isOverrideKind, linePriceStatus, OVERRIDE_KIND_LABELS, type PricedLine } from '../../src/domain/pricing.ts'
import { defaultFollowUp, isFollowUpDue, QUOTE_STATE_LABELS, quoteState, type QuoteTracking, type StoredState } from '../../src/domain/quoteTracking.ts'
import { isValidLine } from '../../src/domain/quote.ts'
import { SERVICE_TYPES } from '../../src/domain/serviceTypes.ts'
import { canTransition, isArchivable, isEditableInPhase1 } from '../../src/domain/statuses.ts'
import { MANAGERS, requireRole } from '../auth.ts'
import { feasibilityFor, loadItemNeeds, loadNeeds } from '../feasibility.ts'
import { applyChangeset, describeChangeset, ModificationError, parseChangeset, planModification } from '../modifications.ts'
import { notify, usersWithRole } from '../notify.ts'
import { saveNeeds } from '../ops.ts'
import { loadSettings } from '../settings.ts'
import type { Db } from '../db.ts'
import { newId, nowIso } from '../db.ts'
import type { EventRow } from '../eventData.ts'
import { audit, auditDiff, insertEvent, type EventFields } from '../repo.ts'

type ClientRow = { id: string; last_name: string; first_name: string; company: string | null; phone: string | null; email: string | null; source: string | null }

const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)

// Validation du corps d'une requête dossier. Tout est facultatif (brouillon, US12-2) mais doit être bien formé.
function parseFields(body: Record<string, unknown>, db: Db): { ok: true; f: EventFields } | { ok: false; error: string } {
  const date = str(body.eventDate)
  const start = str(body.startTime)
  const end = str(body.endTime)
  const clientId = str(body.clientId)
  const type = str(body.serviceType)
  const guests = body.guestCount === null || body.guestCount === undefined || body.guestCount === '' ? null : Number(body.guestCount)
  if (date && (!DATE.test(date) || Number.isNaN(Date.parse(date)))) return { ok: false, error: 'La date n’est pas valide.' }
  if ((start && !TIME.test(start)) || (end && !TIME.test(end))) return { ok: false, error: 'Les heures doivent être au format HH:MM.' }
  if (guests !== null && (!Number.isInteger(guests) || guests <= 0)) return { ok: false, error: 'Le nombre de personnes doit être un nombre entier supérieur à 0.' }
  if (type && !(SERVICE_TYPES as readonly string[]).includes(type)) return { ok: false, error: 'Ce type de prestation n’existe pas.' }
  if (clientId && !db.prepare('SELECT 1 FROM clients WHERE id = ?').get(clientId)) return { ok: false, error: 'Ce client n’existe pas.' }
  return {
    ok: true,
    f: { client_id: clientId, event_date: date, start_time: start, end_time: end, location: str(body.location), guest_count: guests, service_type: type, notes: str(body.notes), onsite_contact: str(body.onsiteContact) },
  }
}

// Dossiers, devis et historique : réservés à admin_ceo et commercial. Les montants ne sortent que par ces routes.
export function eventRoutes(db: Db) {
  const r = Router()
  r.use(requireRole(...MANAGERS))

  // 6.7 : suivi du devis (Envoyé, Accepté, Refusé, À relancer).
  const trackingOf = (id: string): QuoteTracking => {
    const t = db.prepare('SELECT t.status, t.sent_at, e.follow_up_on, t.reason FROM quote_tracking t JOIN events e ON e.id = t.event_id WHERE t.event_id = ?').get(id) as { status: StoredState; sent_at: string | null; follow_up_on: string | null; reason: string | null } | undefined
    return t ? { status: t.status, sentAt: t.sent_at, followUpOn: t.follow_up_on, reason: t.reason } : null
  }
  const saveTracking = (id: string, status: StoredState, p: { sentAt?: string | null; followUpOn?: string | null; reason?: string | null }, userId: string) => {
    const before = trackingOf(id)
    db.prepare('INSERT INTO quote_tracking (event_id, status, sent_at, reason, updated_by, updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT (event_id) DO UPDATE SET status = excluded.status, sent_at = excluded.sent_at, reason = excluded.reason, updated_by = excluded.updated_by, updated_at = excluded.updated_at')
      .run(id, status, p.sentAt === undefined ? (before?.sentAt ?? null) : p.sentAt, p.reason ?? null, userId, nowIso())
    db.prepare('UPDATE events SET follow_up_on = ? WHERE id = ?').run(p.followUpOn ?? null, id)
    audit(db, 'quote_tracking', id, id, 'suivi_devis', before ? QUOTE_STATE_LABELS[before.status] : null, `${QUOTE_STATE_LABELS[status]}${p.followUpOn ? `, relance le ${formatDate(p.followUpOn)}` : ''}${p.reason ? ` — motif : ${p.reason}` : ''}`, userId)
  }

  const toEvent = (e: EventRow) => {
    const c = e.client_id ? (db.prepare('SELECT * FROM clients WHERE id = ?').get(e.client_id) as ClientRow) : null
    const tracking = trackingOf(e.id)
    return {
      id: e.id,
      reference: e.reference,
      status: e.status,
      client: c ? { id: c.id, lastName: c.last_name, firstName: c.first_name, company: c.company, phone: c.phone, email: c.email, source: c.source } : null,
      eventDate: e.event_date,
      startTime: e.start_time,
      endTime: e.end_time,
      location: e.location,
      guestCount: e.guest_count,
      serviceType: e.service_type,
      notes: e.notes,
      onsiteContact: e.onsite_contact,
      invoiceNumber: (db.prepare('SELECT number FROM invoices WHERE event_id = ?').get(e.id) as { number: string } | undefined)?.number ?? null,
      archived: e.archived_at !== null,
      followUpOn: e.follow_up_on,
      followUpDue: isFollowUpDue(e.status, e.follow_up_on, todayIso()),
      departedAt: e.departed_at,
      departureNote: e.departure_note,
      quote: { tracking, state: quoteState(tracking, todayIso()), defaultFollowUpOn: defaultFollowUp(todayIso(), loadSettings(db).quote_followup_days) },
      updatedAt: e.updated_at,
    }
  }
  const find = (id: string) => db.prepare('SELECT * FROM events WHERE id = ?').get(id) as EventRow | undefined
  const draftOf = (e: EventFields) => ({ clientId: e.client_id, eventDate: e.event_date, location: e.location, guestCount: e.guest_count, serviceType: e.service_type as never })

  // US12-4 : la recherche, le filtre et le tri se font dans l'interface sur cette liste.
  r.get('/', (_req, res) => {
    const rows = db.prepare('SELECT * FROM events ORDER BY event_date IS NULL, event_date').all() as EventRow[]
    res.json(rows.map(toEvent))
  })

  r.get('/:id', (req, res) => {
    const e = find(req.params.id)
    if (!e) return void res.status(404).json({ error: 'Dossier introuvable.' })
    res.json(toEvent(e))
  })

  // US12-2 : création d'un brouillon, même incomplet. La référence est attribuée ici.
  r.post('/', (req, res) => {
    const p = parseFields(req.body ?? {}, db)
    if (!p.ok) return void res.status(422).json({ error: p.error })
    const { id } = insertEvent(db, p.f, 'demande', req.user!.id)
    res.status(201).json(toEvent(find(id)!))
  })

  r.put('/:id', (req, res) => {
    const before = find(req.params.id)
    if (!before) return void res.status(404).json({ error: 'Dossier introuvable.' })
    if (!isEditableInPhase1(before.status as never)) return void res.status(409).json({ error: 'Ce dossier ne peut plus être modifié ici pour le moment.' })
    const p = parseFields(req.body ?? {}, db)
    if (!p.ok) return void res.status(422).json({ error: p.error })
    // Un dossier au stade devis doit rester complet.
    if (before.status !== 'demande') {
      const check = checkPrepareQuote('demande', draftOf(p.f))
      if (!check.ok) return void res.status(422).json({ error: check.reason })
    }
    db.transaction(() => {
      db.prepare(
        'UPDATE events SET client_id=@client_id, event_date=@event_date, start_time=@start_time, end_time=@end_time, location=@location, guest_count=@guest_count, service_type=@service_type, notes=@notes, onsite_contact=@onsite_contact, updated_at=@now WHERE id=@id',
      ).run({ ...p.f, id: before.id, now: nowIso() })
      auditDiff(db, 'events', before.id, before.id, { ...before } as never, { ...p.f }, req.user!.id)
    })()
    res.json(toEvent(find(before.id)!))
  })

  // US12-3 : Demande → Devis, uniquement si les champs obligatoires sont complets (règle partagée avec l'interface).
  r.post('/:id/status', (req, res) => {
    const e = find(req.params.id)
    if (!e) return void res.status(404).json({ error: 'Dossier introuvable.' })
    const target = req.body?.status
    if (target !== 'devis' || !canTransition(e.status as never, 'devis')) return void res.status(409).json({ error: 'Ce changement de statut n’est pas possible pour le moment.' })
    const check = checkPrepareQuote(e.status as never, draftOf(e))
    if (!check.ok) return void res.status(422).json({ error: check.reason })
    db.transaction(() => {
      db.prepare('UPDATE events SET status = ?, updated_at = ? WHERE id = ?').run('devis', nowIso(), e.id)
      audit(db, 'events', e.id, e.id, 'status', e.status, 'devis', req.user!.id)
    })()
    res.json(toEvent(find(e.id)!))
  })

  // ---------- Lignes de devis (US12-3) ----------
  type LineRow = { id: string; event_id: string; product_id: string; label: string; quantity: number; unit_price_cents: number | null; min_price_cents: number | null }
  type OverrideRow = {
    id: string; status: 'demandee' | 'accordee'; price_cents: number; min_price_cents: number
    requested_at: string | null; approved_at: string | null; reason: string | null; kind: keyof typeof OVERRIDE_KIND_LABELS | null; request_reason: string | null
    requester: string | null; approver: string | null
  }
  // 6.3 : le prix minimum est celui en vigueur quand la ligne a été ajoutée (un changement de catalogue ne touche que les futurs
  // devis). Cette route n'est ouverte qu'à admin_ceo et commercial.
  const LINE_SQL = `SELECT l.*, p.unit_price_cents, p.min_price_cents FROM quote_lines l LEFT JOIN quote_line_prices p ON p.quote_line_id = l.id`
  // Dérogation en cours (demandée ou accordée) d'une ligne ; les dérogations tombées ou refusées ne comptent plus.
  const activeOverride = (lineId: string) =>
    db
      .prepare(
        `SELECT o.id, o.status, o.price_cents, o.min_price_cents, o.requested_at, o.approved_at, o.reason, o.kind, o.request_reason,
                ru.first_name || ' ' || ru.last_name AS requester, au.first_name || ' ' || au.last_name AS approver
         FROM price_overrides o LEFT JOIN users ru ON ru.id = o.requested_by LEFT JOIN users au ON au.id = o.approved_by
         WHERE o.quote_line_id = ? AND o.status IN ('demandee','accordee') ORDER BY COALESCE(o.approved_at, o.requested_at) DESC LIMIT 1`,
      )
      .get(lineId) as OverrideRow | undefined
  const pricedLine = (l: LineRow): PricedLine => {
    const o = activeOverride(l.id)
    return { id: l.id, label: l.label, unitPrice: (l.unit_price_cents ?? 0) / 100, minPrice: (l.min_price_cents ?? 0) / 100, override: o ? { status: o.status, price: o.price_cents / 100 } : null }
  }
  // Dernier refus du CEO, tant que le prix refusé est encore celui de la ligne.
  const refusalOf = (l: LineRow) =>
    (db.prepare("SELECT reason FROM price_overrides WHERE quote_line_id = ? AND status = 'refusee' AND price_cents = ? ORDER BY approved_at DESC LIMIT 1").get(l.id, l.unit_price_cents) as { reason: string } | undefined)?.reason ?? null
  const toLine = (l: LineRow) => {
    const priced = pricedLine(l)
    const o = activeOverride(l.id)
    // Une fois commandé, un dossier n'est jamais rebloqué : ses lignes ne sont plus signalées.
    const status = linePriceStatus(priced)
    const frozen = find(l.event_id)!.status !== 'devis' && isBlockingStatus(status)
    return {
      id: l.id, eventId: l.event_id, productId: l.product_id, label: l.label, quantity: l.quantity,
      unitPrice: priced.unitPrice, minPrice: priced.minPrice, priceStatus: frozen ? ('ok' as const) : status,
      override: o ? { status: o.status, price: o.price_cents / 100, minPriceAtDecision: o.min_price_cents / 100, requestedBy: o.requester, requestedAt: o.requested_at, approvedBy: o.approver, approvedAt: o.approved_at, reason: o.reason, kind: o.kind ? OVERRIDE_KIND_LABELS[o.kind] : null, requestReason: o.request_reason } : null,
      refusal: status === 'below_min' ? refusalOf(l) : null,
    }
  }
  const linesOf = (eventId: string) => db.prepare(`${LINE_SQL} WHERE l.event_id = ? ORDER BY l.position, l.created_at`).all(eventId) as LineRow[]
  const euro = (n: number) => formatEuro(n)
  const parseLine = (body: Record<string, unknown>) => {
    const quantity = Number(body.quantity)
    const unitPrice = Number(body.unitPrice)
    return isValidLine({ quantity, unitPrice }) ? { quantity, cents: Math.round(unitPrice * 100) } : null
  }

  r.get('/:id/lines', (req, res) => {
    if (!find(req.params.id)) return void res.status(404).json({ error: 'Dossier introuvable.' })
    res.json(linesOf(req.params.id).map(toLine))
  })

  r.post('/:id/lines', (req, res) => {
    const e = find(req.params.id)
    if (!e) return void res.status(404).json({ error: 'Dossier introuvable.' })
    if (e.status !== 'devis') return void res.status(409).json({ error: 'On ne peut ajouter des lignes qu’à un dossier au statut Devis.' })
    const v = parseLine(req.body ?? {})
    if (!v) return void res.status(422).json({ error: 'Indiquez une quantité supérieure à 0 et un prix unitaire (0 ou plus).' })
    const product = db.prepare('SELECT id, name FROM products WHERE id = ?').get(String(req.body?.productId)) as { id: string; name: string } | undefined
    if (!product) return void res.status(422).json({ error: 'Choisissez un produit du catalogue.' })
    const id = newId()
    db.transaction(() => {
      const position = (db.prepare('SELECT COUNT(*) AS n FROM quote_lines WHERE event_id = ?').get(e.id) as { n: number }).n
      db.prepare('INSERT INTO quote_lines (id, event_id, product_id, label, quantity, position, created_at) VALUES (?,?,?,?,?,?,?)').run(id, e.id, product.id, product.name, v.quantity, position, nowIso())
      db.prepare('INSERT INTO quote_line_prices (quote_line_id, unit_price_cents, min_price_cents) VALUES (?,?,COALESCE((SELECT min_price_cents FROM product_prices WHERE product_id = ?), 0))').run(id, v.cents, product.id)
      audit(db, 'quote_lines', id, e.id, '(création)', null, product.name, req.user!.id)
      audit(db, 'quote_line_prices', id, e.id, 'unit_price', null, v.cents / 100, req.user!.id)
    })()
    res.status(201).json(toLine(db.prepare(`${LINE_SQL} WHERE l.id = ?`).get(id) as LineRow))
  })

  r.put('/lines/:lineId', (req, res) => {
    const l = db.prepare(`${LINE_SQL} WHERE l.id = ?`).get(req.params.lineId) as LineRow | undefined
    if (!l) return void res.status(404).json({ error: 'Ligne introuvable.' })
    const e = find(l.event_id)!
    if (e.status !== 'devis') return void res.status(409).json({ error: 'Ce devis ne peut plus être modifié ici.' })
    const v = parseLine(req.body ?? {})
    if (!v) return void res.status(422).json({ error: 'Indiquez une quantité supérieure à 0 et un prix unitaire (0 ou plus).' })
    db.transaction(() => {
      db.prepare('UPDATE quote_lines SET quantity = ? WHERE id = ?').run(v.quantity, l.id)
      db.prepare('UPDATE quote_line_prices SET unit_price_cents = ? WHERE quote_line_id = ?').run(v.cents, l.id)
      audit(db, 'quote_lines', l.id, l.event_id, 'quantity', l.quantity, v.quantity, req.user!.id)
      audit(db, 'quote_line_prices', l.id, l.event_id, 'unit_price', (l.unit_price_cents ?? 0) / 100, v.cents / 100, req.user!.id)
      // US4B-3 : si le prix de la ligne change, la dérogation (ou la demande) tombe.
      if (v.cents !== l.unit_price_cents) {
        const o = activeOverride(l.id)
        if (o) {
          db.prepare("UPDATE price_overrides SET status = 'tombee' WHERE id = ?").run(o.id)
          audit(db, 'price_overrides', o.id, l.event_id, 'derogation', `${o.status === 'accordee' ? 'accordée' : 'demandée'} pour ${l.label} à ${euro(o.price_cents / 100)}`, 'tombée : le prix de la ligne a changé', req.user!.id)
        }
      }
    })()
    res.json({ ok: true })
  })

  r.delete('/lines/:lineId', (req, res) => {
    const l = db.prepare('SELECT * FROM quote_lines WHERE id = ?').get(req.params.lineId) as LineRow | undefined
    if (!l) return void res.status(404).json({ error: 'Ligne introuvable.' })
    if (find(l.event_id)!.status !== 'devis') return void res.status(409).json({ error: 'Ce devis ne peut plus être modifié ici.' })
    db.transaction(() => {
      db.prepare('DELETE FROM quote_lines WHERE id = ?').run(l.id)
      audit(db, 'quote_lines', l.id, l.event_id, '(suppression)', l.label, null, req.user!.id)
    })()
    res.json({ ok: true })
  })

  // ---------- Dérogations de prix (US4B-3) ----------
  // Charge une ligne qui peut recevoir une demande ou une dérogation : dossier au stade Devis, ligne sous le minimum.
  const lineForOverride = (lineId: string): { line: LineRow; priced: PricedLine } | { error: { status: number; message: string } } => {
    const line = db.prepare(`${LINE_SQL} WHERE l.id = ?`).get(lineId) as LineRow | undefined
    if (!line) return { error: { status: 404, message: 'Ligne introuvable.' } }
    if (find(line.event_id)!.status !== 'devis') return { error: { status: 409, message: 'Ce devis ne peut plus être modifié ici.' } }
    const priced = pricedLine(line)
    if (!isBelowMin(priced)) return { error: { status: 409, message: 'Cette ligne n’est pas sous le prix minimum : aucune dérogation n’est nécessaire.' } }
    return { line, priced }
  }

  // 6.3 : « Demander une dérogation » depuis la ligne, avec un motif. Le CEO la voit sur son tableau de bord et la décide
  // (server/routes/overrides.ts).
  r.post('/lines/:lineId/override-request', (req, res) => {
    const found = lineForOverride(req.params.lineId)
    if ('error' in found) return void res.status(found.error.status).json({ error: found.error.message })
    const { line, priced } = found
    const kind = req.body?.kind
    const why = str(req.body?.reason)
    if (!isOverrideKind(kind) || !why) return void res.status(422).json({ error: 'Indiquez la raison de la dérogation et une explication pour le CEO.' })
    if (why.length > 500) return void res.status(422).json({ error: 'Le motif est trop long (500 caractères au maximum).' })
    if (linePriceStatus(priced) !== 'below_min') return void res.status(409).json({ error: 'Une dérogation est déjà demandée ou accordée pour cette ligne.' })
    const id = newId()
    db.transaction(() => {
      db.prepare(
        "INSERT INTO price_overrides (id, event_id, quote_line_id, status, price_cents, min_price_cents, kind, request_reason, requested_by, requested_at) VALUES (?,?,?,'demandee',?,?,?,?,?,?)",
      ).run(id, line.event_id, line.id, line.unit_price_cents ?? 0, line.min_price_cents ?? 0, kind, why, req.user!.id, nowIso())
      const ref = find(line.event_id)!.reference
      notify(db, usersWithRole(db, 'admin_ceo'), line.event_id, 'demande_derogation', `Dérogation de prix demandée : ${ref}`, [`${line.label} (${OVERRIDE_KIND_LABELS[kind].toLowerCase()}) : ${why}`, 'Ouvrez « Demandes à décider ».'])
      audit(db, 'price_overrides', id, line.event_id, 'derogation', null, `demandée pour ${line.label} à ${euro(priced.unitPrice)} (minimum ${euro(priced.minPrice)}) — ${OVERRIDE_KIND_LABELS[kind].toLowerCase()} : ${why}`, req.user!.id)
    })()
    res.status(201).json(toLine(db.prepare(`${LINE_SQL} WHERE l.id = ?`).get(line.id) as LineRow))
  })

  // Seul admin_ceo accorde une dérogation, avec un motif obligatoire (qui, quand, motif, prix accordé, minimum du moment).
  r.post('/lines/:lineId/override', requireRole('admin_ceo'), (req, res) => {
    const reason = str(req.body?.reason)
    if (!reason) return void res.status(422).json({ error: 'Indiquez le motif de la dérogation.' })
    if (reason.length > 500) return void res.status(422).json({ error: 'Le motif est trop long (500 caractères au maximum).' })
    const found = lineForOverride(String(req.params.lineId))
    if ('error' in found) return void res.status(found.error.status).json({ error: found.error.message })
    const { line, priced } = found
    if (linePriceStatus(priced) === 'waived') return void res.status(409).json({ error: 'Une dérogation est déjà accordée pour cette ligne.' })
    const pending = activeOverride(line.id)
    const now = nowIso()
    db.transaction(() => {
      let id = pending?.id
      if (id) {
        db.prepare("UPDATE price_overrides SET status = 'accordee', price_cents = ?, min_price_cents = ?, approved_by = ?, approved_at = ?, reason = ? WHERE id = ?").run(line.unit_price_cents ?? 0, line.min_price_cents ?? 0, req.user!.id, now, reason, id)
      } else {
        id = newId()
        db.prepare("INSERT INTO price_overrides (id, event_id, quote_line_id, status, price_cents, min_price_cents, approved_by, approved_at, reason) VALUES (?,?,?,'accordee',?,?,?,?,?)").run(id, line.event_id, line.id, line.unit_price_cents ?? 0, line.min_price_cents ?? 0, req.user!.id, now, reason)
      }
      audit(db, 'price_overrides', id, line.event_id, 'derogation', pending ? 'demandée' : null, `accordée pour ${line.label} à ${euro(priced.unitPrice)} (minimum ${euro(priced.minPrice)}) — motif : ${reason}`, req.user!.id)
    })()
    res.json(toLine(db.prepare(`${LINE_SQL} WHERE l.id = ?`).get(line.id) as LineRow))
  })

  // admin_ceo retire une dérogation accordée, avec un motif obligatoire, tracé dans l'historique.
  r.post('/lines/:lineId/override-revoke', requireRole('admin_ceo'), (req, res) => {
    const reason = str(req.body?.reason)
    if (!reason) return void res.status(422).json({ error: 'Indiquez le motif du retrait de la dérogation.' })
    if (reason.length > 500) return void res.status(422).json({ error: 'Le motif est trop long (500 caractères au maximum).' })
    const line = db.prepare(`${LINE_SQL} WHERE l.id = ?`).get(String(req.params.lineId)) as LineRow | undefined
    if (!line) return void res.status(404).json({ error: 'Ligne introuvable.' })
    if (find(line.event_id)!.status !== 'devis') return void res.status(409).json({ error: 'Ce devis ne peut plus être modifié ici.' })
    const o = activeOverride(line.id)
    if (!o || o.status !== 'accordee') return void res.status(409).json({ error: 'Aucune dérogation accordée à retirer pour cette ligne.' })
    db.transaction(() => {
      db.prepare("UPDATE price_overrides SET status = 'tombee' WHERE id = ?").run(o.id)
      audit(db, 'price_overrides', o.id, line.event_id, 'derogation', `accordée pour ${line.label} à ${euro(o.price_cents / 100)} par ${o.approver}`, `retirée par ${req.user!.firstName} ${req.user!.lastName} — motif : ${reason}`, req.user!.id)
    })()
    res.json(toLine(db.prepare(`${LINE_SQL} WHERE l.id = ?`).get(line.id) as LineRow))
  })

  // ---------- Besoins en ressources (US4A) ----------
  // Proposés par la règle de src/domain/feasibility.ts (1 serveur / 25, 1 chauffeur et 1 véhicule / 150), modifiables.
  const needsPayload = (e: EventRow) => {
    const n = loadNeeds(db, e)
    const itemNeeds = loadItemNeeds(db, e.id)
    const items = (db.prepare('SELECT id, name, unit, kind, stock_quantity FROM critical_items ORDER BY kind, name').all() as { id: string; name: string; unit: string; kind: string; stock_quantity: number }[]).map((i) => ({
      id: i.id, name: i.name, unit: i.unit, kind: i.kind, stock: i.stock_quantity, quantity: itemNeeds[i.id] ?? 0,
    }))
    return { needs: n.needs, suggestion: n.suggestion, stored: n.stored, customized: n.customized, items }
  }

  r.get('/:id/needs', (req, res) => {
    const e = find(req.params.id)
    if (!e) return void res.status(404).json({ error: 'Dossier introuvable.' })
    res.json(needsPayload(e))
  })

  r.put('/:id/needs', (req, res) => {
    const e = find(req.params.id)
    if (!e) return void res.status(404).json({ error: 'Dossier introuvable.' })
    if (e.status !== 'devis') return void res.status(409).json({ error: 'Pour une commande, les besoins se changent avec « Modifier la commande ».' })
    const body = (req.body ?? {}) as { needs?: Record<string, unknown>; items?: { itemId: string; quantity: number }[] }
    const next = {} as ResourceNeeds
    for (const k of RESOURCE_KINDS) {
      const v = Number(body.needs?.[k])
      if (!Number.isInteger(v) || v < 0 || v > 200) return void res.status(422).json({ error: 'Les besoins doivent être des nombres entiers entre 0 et 200.' })
      next[k] = v
    }
    const items = (body.items ?? []).filter((i) => Number(i.quantity) > 0)
    for (const i of items) {
      if (!db.prepare('SELECT 1 FROM critical_items WHERE id = ?').get(i.itemId)) return void res.status(422).json({ error: 'Cet article critique n’existe pas.' })
      if (!Number.isFinite(Number(i.quantity))) return void res.status(422).json({ error: 'Indiquez une quantité valide pour chaque article.' })
    }
    saveNeeds(db, e, next, items.map((i) => ({ itemId: i.itemId, quantity: Number(i.quantity) })), req.user!.id)
    res.json(needsPayload(find(e.id)!))
  })

  // Aperçu de faisabilité (vert / orange / rouge + libellé), sans rien modifier.
  r.get('/:id/feasibility', (req, res) => {
    const e = find(req.params.id)
    if (!e) return void res.status(404).json({ error: 'Dossier introuvable.' })
    res.json(feasibilityFor(db, e))
  })

  // ---------- Valider la commande (Devis → Commandé) ----------
  const orderContext = (e: EventRow): OrderContext => ({ event: { startTime: e.start_time, endTime: e.end_time }, lines: linesOf(e.id).map(pricedLine), feasibility: feasibilityFor(db, e) ?? undefined })

  // Aperçu des contrôles, sans rien modifier : l'écran affiche en permanence ce qui bloque encore.
  r.get('/:id/checks', (req, res) => {
    const e = find(req.params.id)
    if (!e) return void res.status(404).json({ error: 'Dossier introuvable.' })
    if (e.status !== 'devis') return void res.json({ ok: true, blockers: [], onlyFeasibility: false })
    const v = validateOrder(orderContext(e))
    res.json({ ...v, onlyFeasibility: !v.ok && v.blockers.every((b) => b.check === FEASIBILITY_CHECK_ID) })
  })

  // Action unique « Valider la commande » : la liste de contrôles (src/domain/orderValidation.ts) est exécutée ici.
  // US4A : tout est disponible → passage automatique à Commandé. Sinon le dossier reste en Devis avec le motif.
  // Seul admin_ceo peut forcer, avec une justification obligatoire tracée ; le forçage ne lève QUE la faisabilité.
  r.post('/:id/validate', (req, res) => {
    const e = find(req.params.id)
    if (!e) return void res.status(404).json({ error: 'Dossier introuvable.' })
    if (e.status !== 'devis' || !canTransition('devis', 'commande')) return void res.status(409).json({ error: 'Seul un dossier au statut Devis peut être validé.' })
    const force = req.body?.forceFeasibility === true
    const justification = str(req.body?.justification)
    if (force && req.user!.role !== 'admin_ceo') return void res.status(403).json({ error: 'Seul l’administrateur (CEO) peut forcer la validation.' })
    if (force && !justification) return void res.status(422).json({ error: 'Indiquez la justification du forçage : elle sera conservée dans l’historique.' })
    if (force && justification!.length > 500) return void res.status(422).json({ error: 'La justification est trop longue (500 caractères au maximum).' })
    const ctx = orderContext(e)
    const result = validateOrder(ctx, undefined, force ? [FEASIBILITY_CHECK_ID] : [])
    if (!result.ok) return void res.status(422).json({ error: 'La commande ne peut pas être validée pour le moment.', ...result, onlyFeasibility: result.blockers.every((b) => b.check === FEASIBILITY_CHECK_ID) })
    db.transaction(() => {
      db.prepare('UPDATE events SET status = ?, updated_at = ? WHERE id = ?').run('commande', nowIso(), e.id)
      audit(db, 'events', e.id, e.id, 'status', 'devis', 'commande', req.user!.id)
      saveTracking(e.id, 'accepte', {}, req.user!.id)
      // Le forçage n'est tracé que s'il a réellement levé un manque constaté.
      if (force && ctx.feasibility && ctx.feasibility.shortages.length > 0) {
        db.prepare('INSERT INTO feasibility_overrides (id, event_id, approved_by, justification, shortages, at) VALUES (?,?,?,?,?,?)').run(newId(), e.id, req.user!.id, justification, JSON.stringify(ctx.feasibility.messages), nowIso())
        audit(db, 'feasibility_overrides', e.id, e.id, 'forcage_faisabilite', null, `${ctx.feasibility.messages.join(' ; ')} — justification : ${justification}`, req.user!.id)
      }
    })()
    res.json(toEvent(find(e.id)!))
  })

  // ---------- Modifier une commande à la dernière minute (US6) ----------
  // 6.3 : tout s'applique jusqu'à 24 h avant le début ; après, la modification part en demande d'accord au CEO (jamais bloquée
  // définitivement). Seul un événement passé, clôturé ou pas encore commandé ne se modifie pas ici.
  const OPEN = ['commande', 'en_cours']
  const modificationInfo = (e: EventRow, role: string) => {
    const deadlineHours = loadSettings(db).modification_deadline_hours
    const hours = e.event_date ? hoursBeforeEvent(e.event_date, e.start_time, nowLocal()) : 0
    const past = e.event_date !== null && e.event_date < todayIso()
    const mode = !OPEN.includes(e.status) || past ? ('refuse' as const) : modificationMode(role, hours, deadlineHours)
    return { mode, past, hoursBefore: hours, deadlineHours, explanation: explainMode(mode, hours, deadlineHours) }
  }

  r.get('/:id/modification', (req, res) => {
    const e = find(req.params.id)
    if (!e) return void res.status(404).json({ error: 'Dossier introuvable.' })
    const info = modificationInfo(e, req.user!.role)
    const pending = db
      .prepare("SELECT c.id, c.summary, c.requested_at, u.first_name || ' ' || u.last_name AS requester FROM change_requests c JOIN users u ON u.id = c.requested_by WHERE c.event_id = ? AND c.status = 'en_attente' ORDER BY c.requested_at")
      .all(e.id) as { id: string; summary: string; requested_at: string; requester: string }[]
    // US6-4 : dépassement de ressources = message explicatif sur la fiche (jamais bloquant pour une commande existante).
    const report = e.status === 'commande' || e.status === 'en_cours' ? feasibilityFor(db, e) : null
    const forced = db.prepare('SELECT o.justification, o.at, u.first_name || \' \' || u.last_name AS by FROM feasibility_overrides o JOIN users u ON u.id = o.approved_by WHERE o.event_id = ? ORDER BY o.at DESC LIMIT 1').get(e.id) as { justification: string; at: string; by: string } | undefined
    res.json({
      ...info,
      pending: pending.map((p) => ({ id: p.id, lines: JSON.parse(p.summary) as string[], requestedBy: p.requester, requestedAt: p.requested_at })),
      warnings: report?.messages ?? [],
      forced: forced ? { justification: forced.justification, at: forced.at, by: forced.by } : null,
    })
  })

  r.post('/:id/modify', (req, res) => {
    const e = find(req.params.id)
    if (!e) return void res.status(404).json({ error: 'Dossier introuvable.' })
    if (!OPEN.includes(e.status)) return void res.status(409).json({ error: 'Seul un dossier commandé se modifie ici : un devis se modifie directement dans le devis.' })
    const info = modificationInfo(e, req.user!.role)
    if (info.mode === 'refuse') return void res.status(409).json({ error: info.past ? 'L’événement est passé : sa commande ne peut plus être modifiée.' : info.explanation })
    try {
      const cs = parseChangeset(db, e, req.body)
      if (planModification(db, cs, req.user!.role, info.hoursBefore) === 'direct') {
        const priceReason = req.user!.role === 'admin_ceo' ? str(req.body?.priceOverrideReason) : null
        const result = applyChangeset(db, e, cs, req.user!.id, { priceOverrideReason: priceReason })
        const fresh = find(e.id)!
        return void res.json({ applied: true, changes: result.changes.map((c) => c.financialText ?? c.text), notified: result.notified, warnings: feasibilityFor(db, fresh)?.messages ?? [] })
      }
      // Après la limite, ou avec un prix sous le minimum : demande en attente de l'accord du CEO.
      const described = describeChangeset(db, e, cs)
      if (described.length === 0) throw new ModificationError(422, 'Ces valeurs sont déjà celles du dossier : aucune modification à enregistrer.')
      const id = newId()
      const lines = described.map((c) => c.financialText ?? c.text)
      db.transaction(() => {
        db.prepare('INSERT INTO change_requests (id, event_id, requested_by, requested_at, payload, summary) VALUES (?,?,?,?,?,?)').run(id, e.id, req.user!.id, nowIso(), JSON.stringify(cs), JSON.stringify(lines))
        audit(db, 'change_requests', id, e.id, 'demande_modification', null, `en attente : ${lines.join(' ; ')}`, req.user!.id)
        notify(db, usersWithRole(db, 'admin_ceo'), e.id, 'demande_modification', `Demande de modification à valider : ${e.reference}`, [`${req.user!.firstName} ${req.user!.lastName} demande une modification ${info.hoursBefore >= 0 ? `à ${info.hoursBefore} h de l’événement` : 'pendant l’événement'}. Ouvrez « Demandes à décider » pour l’accepter ou la refuser.`])
      })()
      res.status(202).json({ applied: false, requestId: id, changes: lines })
    } catch (err) {
      if (err instanceof ModificationError) return void res.status(err.status).json({ error: err.message, details: err.details })
      throw err
    }
  })

  // ---------- Relances (6.7) : prospection et devis ----------
  r.get('/:id/follow-ups', (req, res) => {
    const rows = db.prepare("SELECT f.id, f.note, f.next_on, f.at, u.first_name || ' ' || u.last_name AS by FROM follow_ups f LEFT JOIN users u ON u.id = f.by_id WHERE f.event_id = ? ORDER BY f.at DESC").all(req.params.id) as { id: string; note: string; next_on: string | null; at: string; by: string | null }[]
    res.json(rows.map((f) => ({ id: f.id, note: f.note, nextOn: f.next_on, at: f.at, by: f.by })))
  })
  r.post('/:id/follow-ups', (req, res) => {
    const e = find(req.params.id)
    if (!e) return void res.status(404).json({ error: 'Dossier introuvable.' })
    if (e.status !== 'demande' && e.status !== 'devis') return void res.status(409).json({ error: 'On relance un client en prospection ou au stade du devis.' })
    const note = str(req.body?.note)
    const next = str(req.body?.nextOn)
    if (!note || note.length > 500) return void res.status(422).json({ error: 'Résumez la réponse du client (500 caractères au maximum).' })
    if (!next || !DATE.test(next) || next < todayIso()) return void res.status(422).json({ error: 'Indiquez la date de la prochaine relance.' })
    db.transaction(() => {
      db.prepare('INSERT INTO follow_ups (id, event_id, note, next_on, by_id, at) VALUES (?,?,?,?,?,?)').run(newId(), e.id, note, next, req.user!.id, nowIso())
      db.prepare('UPDATE events SET follow_up_on = ?, updated_at = ? WHERE id = ?').run(next, nowIso(), e.id)
      audit(db, 'follow_ups', e.id, e.id, 'relance', null, `${note} (prochaine relance le ${formatDate(next)})`, req.user!.id)
    })()
    res.json(toEvent(find(e.id)!))
  })

  // ---------- Suivi du devis (6.7) ----------
  r.post('/:id/tracking', (req, res) => {
    const e = find(req.params.id)
    if (!e) return void res.status(404).json({ error: 'Dossier introuvable.' })
    const status = req.body?.status as StoredState
    if (e.status !== 'devis' && !(e.status === 'demande' && status === 'refuse')) return void res.status(409).json({ error: 'Le suivi concerne un dossier au statut Devis.' })
    const follow = str(req.body?.followUpOn)
    const reason = str(req.body?.reason)
    if (!['envoye', 'accepte', 'refuse'].includes(status)) return void res.status(422).json({ error: 'Suivi inconnu.' })
    if (status === 'envoye' && linesOf(e.id).length === 0) return void res.status(422).json({ error: 'Le devis est vide : ajoutez au moins une ligne avant de l’envoyer.' })
    if (status === 'envoye' && (!follow || !DATE.test(follow) || follow < todayIso())) return void res.status(422).json({ error: 'Indiquez une date de relance à partir d’aujourd’hui.' })
    if (status === 'refuse' && !reason) return void res.status(422).json({ error: 'Indiquez le motif donné par le client.' })
    if (reason && reason.length > 500) return void res.status(422).json({ error: 'Le motif est trop long (500 caractères au maximum).' })
    db.transaction(() => {
      saveTracking(e.id, status, { sentAt: status === 'envoye' ? todayIso() : undefined, followUpOn: status === 'envoye' ? follow : null, reason: status === 'refuse' ? reason : null }, req.user!.id)
      if (status === 'refuse') {
        // Un refus clôt proprement le dossier : statut « Refusé », demandes de dérogation en attente abandonnées.
        db.prepare("UPDATE events SET status = 'refuse', updated_at = ? WHERE id = ?").run(nowIso(), e.id)
        audit(db, 'events', e.id, e.id, 'status', e.status, 'refuse', req.user!.id)
        db.prepare("UPDATE price_overrides SET status = 'tombee' WHERE event_id = ? AND status = 'demandee'").run(e.id)
      }
    })()
    res.json(toEvent(find(e.id)!))
  })

  // ---------- Archives : un dossier terminé quitte la liste, mais reste consultable ----------
  r.post('/:id/archive', (req, res) => {
    const e = find(req.params.id)
    if (!e) return void res.status(404).json({ error: 'Dossier introuvable.' })
    const archived = req.body?.archived === true
    if (archived && !isArchivable(e.status as never)) return void res.status(409).json({ error: 'Seul un dossier clôturé ou refusé s’archive.' })
    db.transaction(() => {
      db.prepare('UPDATE events SET archived_at = ? WHERE id = ?').run(archived ? nowIso() : null, e.id)
      audit(db, 'events', e.id, e.id, 'archive', e.archived_at ? 'archivé' : 'actif', archived ? 'archivé' : 'actif', req.user!.id)
    })()
    res.json(toEvent(find(e.id)!))
  })

  // ---------- Historique ----------
  r.get('/:id/history', (req, res) => {
    const rows = db
      .prepare(
        `SELECT a.id, a.table_name, a.field, a.old_value, a.new_value, a.changed_at, u.first_name, u.last_name
         FROM audit_log a LEFT JOIN users u ON u.id = a.changed_by
         WHERE a.event_id = ? ORDER BY a.changed_at DESC, a.id DESC LIMIT 100`,
      )
      .all(req.params.id) as { id: number; table_name: string; field: string; old_value: string | null; new_value: string | null; changed_at: string; first_name: string | null; last_name: string | null }[]
    res.json(rows.map((a) => ({ id: a.id, table: a.table_name, field: a.field, oldValue: a.old_value, newValue: a.new_value, changedBy: a.first_name ? `${a.first_name} ${a.last_name}` : null, changedAt: a.changed_at })))
  })

  return r
}
