import { Router } from 'express'
import type { Changeset } from '../../src/domain/modification.ts'
import { MANAGERS, requireRole } from '../auth.ts'
import type { Db } from '../db.ts'
import { nowIso } from '../db.ts'
import { getEvent, titleOf } from '../eventData.ts'
import { applyChangeset, ModificationError, parseChangeset } from '../modifications.ts'
import { notify } from '../notify.ts'
import { audit } from '../repo.ts'

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)

type Row = { id: string; event_id: string; requested_by: string; requested_at: string; payload: string; summary: string; status: string; decided_by: string | null; decided_at: string | null; decision_reason: string | null }

// US6-2 : demandes de modification au-delà de la date limite. Lecture : admin_ceo et commercial (elles contiennent les prix) ;
// décision : admin_ceo seul. Aucune de ces routes n'est ouverte aux rôles terrain, RH, cuisine ou facturation.
export function changeRoutes(db: Db) {
  const r = Router()
  r.use(requireRole(...MANAGERS))

  const nameOf = (id: string | null) => (id ? ((db.prepare("SELECT first_name || ' ' || last_name AS n FROM users WHERE id = ?").get(id) as { n: string } | undefined)?.n ?? null) : null)
  const view = (c: Row) => {
    const e = getEvent(db, c.event_id)!
    return {
      id: c.id, eventId: c.event_id, reference: e.reference, title: titleOf(db, e), eventDate: e.event_date,
      requestedBy: nameOf(c.requested_by), requestedAt: c.requested_at, lines: JSON.parse(c.summary) as string[],
      status: c.status, decidedBy: nameOf(c.decided_by), decidedAt: c.decided_at, decisionReason: c.decision_reason,
    }
  }

  r.get('/', (req, res) => {
    const all = req.query.status === 'toutes'
    const rows = db.prepare(`SELECT * FROM change_requests ${all ? '' : "WHERE status = 'en_attente'"} ORDER BY requested_at DESC LIMIT 100`).all() as Row[]
    res.json(rows.map(view))
  })

  const pending = (id: string): Row | null => {
    const c = db.prepare('SELECT * FROM change_requests WHERE id = ?').get(id) as Row | undefined
    return c ?? null
  }

  r.post('/:id/accept', requireRole('admin_ceo'), (req, res) => {
    const c = pending(String(req.params.id))
    if (!c) return void res.status(404).json({ error: 'Demande introuvable.' })
    if (c.status !== 'en_attente') return void res.status(409).json({ error: 'Cette demande a déjà été traitée.' })
    const e = getEvent(db, c.event_id)!
    if (e.status !== 'commande') return void res.status(409).json({ error: 'Le dossier n’est plus au statut Commandé : la demande ne peut plus s’appliquer.' })
    try {
      const cs = parseChangeset(db, e, JSON.parse(c.payload)) as Changeset
      db.transaction(() => {
        applyChangeset(db, e, cs, req.user!.id, { priceOverrideReason: str(req.body?.priceOverrideReason) })
        db.prepare("UPDATE change_requests SET status = 'acceptee', decided_by = ?, decided_at = ? WHERE id = ?").run(req.user!.id, nowIso(), c.id)
        audit(db, 'change_requests', c.id, e.id, 'demande_modification', 'en attente', `acceptée par ${req.user!.firstName} ${req.user!.lastName}`, req.user!.id)
        notify(db, [c.requested_by], e.id, 'demande_acceptee', `Demande acceptée : ${e.reference}`, ['Votre demande de modification a été acceptée et appliquée.'])
      })()
    } catch (err) {
      if (err instanceof ModificationError) return void res.status(err.status).json({ error: err.message, details: err.details })
      throw err
    }
    res.json({ ok: true })
  })

  r.post('/:id/refuse', requireRole('admin_ceo'), (req, res) => {
    const reason = str(req.body?.reason)
    if (!reason) return void res.status(422).json({ error: 'Indiquez le motif du refus : il sera transmis au commercial.' })
    if (reason.length > 500) return void res.status(422).json({ error: 'Le motif est trop long (500 caractères au maximum).' })
    const c = pending(String(req.params.id))
    if (!c) return void res.status(404).json({ error: 'Demande introuvable.' })
    if (c.status !== 'en_attente') return void res.status(409).json({ error: 'Cette demande a déjà été traitée.' })
    const e = getEvent(db, c.event_id)!
    db.transaction(() => {
      db.prepare("UPDATE change_requests SET status = 'refusee', decided_by = ?, decided_at = ?, decision_reason = ? WHERE id = ?").run(req.user!.id, nowIso(), reason, c.id)
      audit(db, 'change_requests', c.id, e.id, 'demande_modification', 'en attente', `refusée par ${req.user!.firstName} ${req.user!.lastName} — motif : ${reason}`, req.user!.id)
      notify(db, [c.requested_by], e.id, 'demande_refusee', `Demande refusée : ${e.reference}`, [`Votre demande de modification a été refusée. Motif : ${reason}`])
    })()
    res.json({ ok: true })
  })

  return r
}
