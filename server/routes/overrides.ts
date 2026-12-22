import { Router } from 'express'
import { OVERRIDE_KIND_LABELS, type OverrideKind } from '../../src/domain/pricing.ts'
import { requireRole } from '../auth.ts'
import type { Db } from '../db.ts'
import { nowIso } from '../db.ts'
import { getEvent, titleOf } from '../eventData.ts'
import { customerOf } from '../invoicing.ts'
import { notify } from '../notify.ts'
import { audit } from '../repo.ts'

type Row = { id: string; event_id: string; quote_line_id: string; label: string; quantity: number; price_cents: number; min_price_cents: number; kind: OverrideKind | null; request_reason: string | null; requested_by: string | null; requested_at: string; by: string | null }

// 6.3 : demandes de dérogation de prix (cadeau, client particulier). Décision : CEO SEUL. Des montants circulent ici.
export function overrideRoutes(db: Db) {
  const r = Router()
  r.use(requireRole('admin_ceo'))
  const SQL = `SELECT o.*, l.label, l.quantity, u.first_name || ' ' || u.last_name AS by FROM price_overrides o JOIN quote_lines l ON l.id = o.quote_line_id
    JOIN events e ON e.id = o.event_id LEFT JOIN users u ON u.id = o.requested_by WHERE o.status = 'demandee' AND e.status = 'devis'`

  r.get('/', (_req, res) => {
    res.json((db.prepare(`${SQL} ORDER BY o.requested_at`).all() as Row[]).map((o) => {
      const e = getEvent(db, o.event_id)!
      return {
        id: o.id, eventId: o.event_id, reference: e.reference, title: titleOf(db, e), customer: customerOf(db, e.client_id), product: o.label, quantity: o.quantity,
        price: o.price_cents / 100, minPrice: o.min_price_cents / 100, effect: Math.round((o.min_price_cents - o.price_cents) * o.quantity) / 100,
        kind: o.kind ? OVERRIDE_KIND_LABELS[o.kind] : null, reason: o.request_reason, requestedBy: o.by, requestedAt: o.requested_at,
      }
    }))
  })

  r.post('/:id/:decision', (req, res) => {
    const accept = req.params.decision === 'accept'
    if (!accept && req.params.decision !== 'refuse') return void res.status(404).json({ error: 'Décision inconnue.' })
    const o = db.prepare(`${SQL} AND o.id = ?`).get(req.params.id) as Row | undefined
    if (!o) return void res.status(404).json({ error: 'Cette demande n’existe plus ou a déjà été traitée.' })
    const text = typeof req.body?.reason === 'string' ? req.body.reason.trim() : ''
    if (!accept && !text) return void res.status(422).json({ error: 'Indiquez le motif du refus : il sera transmis au commercial.' })
    if (text.length > 500) return void res.status(422).json({ error: 'Le motif est trop long (500 caractères au maximum).' })
    const reason = text || o.request_reason || (o.kind ? OVERRIDE_KIND_LABELS[o.kind] : 'Accord du CEO')
    const e = getEvent(db, o.event_id)!
    db.transaction(() => {
      db.prepare('UPDATE price_overrides SET status = ?, approved_by = ?, approved_at = ?, reason = ? WHERE id = ?').run(accept ? 'accordee' : 'refusee', req.user!.id, nowIso(), reason, o.id)
      audit(db, 'price_overrides', o.id, o.event_id, 'derogation', `demandée pour ${o.label}`, `${accept ? 'accordée' : 'refusée'} — motif : ${reason}`, req.user!.id)
      if (o.requested_by) notify(db, [o.requested_by], o.event_id, 'derogation', `Dérogation ${accept ? 'accordée' : 'refusée'} : ${e.reference}`, [`${o.label}.${accept ? '' : ` Motif : ${reason}`}`])
    })()
    res.json({ ok: true })
  })
  return r
}
