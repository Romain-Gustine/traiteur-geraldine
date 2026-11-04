import { Router } from 'express'
import { checkPrepareQuote } from '../../src/domain/eventRules.ts'
import { isValidLine } from '../../src/domain/quote.ts'
import { SERVICE_TYPES } from '../../src/domain/serviceTypes.ts'
import { canTransition, isEditableInPhase1 } from '../../src/domain/statuses.ts'
import { MANAGERS, requireRole } from '../auth.ts'
import type { Db } from '../db.ts'
import { newId, nowIso } from '../db.ts'
import { audit, auditDiff, insertEvent, type EventFields } from '../repo.ts'

type EventRow = EventFields & { id: string; reference: string; status: string; updated_at: string }
type ClientRow = { id: string; last_name: string; first_name: string; company: string | null; phone: string | null; email: string | null }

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
    f: { client_id: clientId, event_date: date, start_time: start, end_time: end, location: str(body.location), guest_count: guests, service_type: type, notes: str(body.notes) },
  }
}

// Dossiers, devis et historique : réservés à admin_ceo et commercial. Les montants ne sortent que par ces routes.
export function eventRoutes(db: Db) {
  const r = Router()
  r.use(requireRole(...MANAGERS))

  const toEvent = (e: EventRow) => {
    const c = e.client_id ? (db.prepare('SELECT * FROM clients WHERE id = ?').get(e.client_id) as ClientRow) : null
    return {
      id: e.id,
      reference: e.reference,
      status: e.status,
      client: c ? { id: c.id, lastName: c.last_name, firstName: c.first_name, company: c.company, phone: c.phone, email: c.email } : null,
      eventDate: e.event_date,
      startTime: e.start_time,
      endTime: e.end_time,
      location: e.location,
      guestCount: e.guest_count,
      serviceType: e.service_type,
      notes: e.notes,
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
        'UPDATE events SET client_id=@client_id, event_date=@event_date, start_time=@start_time, end_time=@end_time, location=@location, guest_count=@guest_count, service_type=@service_type, notes=@notes, updated_at=@now WHERE id=@id',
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
  type LineRow = { id: string; event_id: string; product_id: string; label: string; quantity: number; unit_price_cents: number | null }
  const toLine = (l: LineRow) => ({ id: l.id, eventId: l.event_id, productId: l.product_id, label: l.label, quantity: l.quantity, unitPrice: (l.unit_price_cents ?? 0) / 100 })
  const LINE_SQL = 'SELECT l.*, p.unit_price_cents FROM quote_lines l LEFT JOIN quote_line_prices p ON p.quote_line_id = l.id'
  const parseLine = (body: Record<string, unknown>) => {
    const quantity = Number(body.quantity)
    const unitPrice = Number(body.unitPrice)
    return isValidLine({ quantity, unitPrice }) ? { quantity, cents: Math.round(unitPrice * 100) } : null
  }

  r.get('/:id/lines', (req, res) => {
    if (!find(req.params.id)) return void res.status(404).json({ error: 'Dossier introuvable.' })
    res.json((db.prepare(`${LINE_SQL} WHERE l.event_id = ? ORDER BY l.position, l.created_at`).all(req.params.id) as LineRow[]).map(toLine))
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
      db.prepare('INSERT INTO quote_line_prices (quote_line_id, unit_price_cents) VALUES (?,?)').run(id, v.cents)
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
