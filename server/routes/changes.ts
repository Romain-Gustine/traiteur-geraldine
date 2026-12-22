import { Router, type Request, type Response } from 'express'
import type { Changeset } from '../../src/domain/modification.ts'
import { canDecideChanges } from '../../src/domain/settings.ts'
import { requireRole } from '../auth.ts'
import type { Db } from '../db.ts'
import { nowIso } from '../db.ts'
import { getEvent, titleOf } from '../eventData.ts'
import { applyChangeset, ModificationError, parseChangeset } from '../modifications.ts'
import { notify } from '../notify.ts'
import { audit } from '../repo.ts'
import { loadSettings } from '../settings.ts'

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)

type Row = { id: string; event_id: string; requested_by: string; requested_at: string; payload: string; summary: string; public_summary: string; needs_ceo: number; status: string; decided_by: string | null; decided_at: string | null; decision_reason: string | null }

// US6-2 : demandes de modification au-delà de la date limite. Lecture : admin_ceo et commercial (avec les prix), responsable
// événementiel (version sans aucun prix). Décision : admin_ceo, ou le rôle à qui le CEO a délégué ce droit (6.4), sauf si un prix
// passe sous le minimum (needs_ceo). Aucune de ces routes n'est ouverte aux rôles terrain, RH, cuisine ou facturation.
export function changeRoutes(db: Db) {
  const r = Router()
  r.use(requireRole('admin_ceo', 'commercial', 'responsable_evenementiel'))

  const nameOf = (id: string | null) => (id ? ((db.prepare("SELECT first_name || ' ' || last_name AS n FROM users WHERE id = ?").get(id) as { n: string } | undefined)?.n ?? null) : null)
  const decides = (role: string, c: Row) => role === 'admin_ceo' || (c.needs_ceo === 0 && canDecideChanges(role, loadSettings(db)))
  const view = (role: string) => (c: Row) => {
    const e = getEvent(db, c.event_id)!
    return {
      id: c.id, eventId: c.event_id, reference: e.reference, title: titleOf(db, e), eventDate: e.event_date,
      requestedBy: nameOf(c.requested_by), requestedAt: c.requested_at, lines: JSON.parse(role === 'responsable_evenementiel' ? c.public_summary : c.summary) as string[], needsCeo: c.needs_ceo === 1, canDecide: decides(role, c),
      status: c.status, decidedBy: nameOf(c.decided_by), decidedAt: c.decided_at, decisionReason: c.decision_reason,
    }
  }

  r.get('/', (req, res) => {
    const all = req.query.status === 'toutes'
    const rows = db.prepare(`SELECT * FROM change_requests ${all ? '' : "WHERE status = 'en_attente'"} ORDER BY requested_at DESC LIMIT 100`).all() as Row[]
    res.json(rows.map(view(req.user!.role)))
  })

  const pending = (id: string): Row | null => {
    const c = db.prepare('SELECT * FROM change_requests WHERE id = ?').get(id) as Row | undefined
    return c ?? null
  }

  // Le droit de décider est vérifié avant tout le reste (403 même si la demande n'existe pas).
  const allowed = (req: Request, res: Response, c: Row | null): boolean => {
    const ok = c ? decides(req.user!.role, c) : canDecideChanges(req.user!.role, loadSettings(db))
    if (!ok) res.status(403).json({ error: c?.needs_ceo ? 'Un prix passe sous le minimum : seul le CEO peut décider.' : 'Seul le CEO, ou la personne à qui il a délégué ce droit, peut décider.' })
    return ok
  }

  r.post('/:id/accept', (req, res) => {
    const c = pending(String(req.params.id))
    if (!allowed(req, res, c)) return
    if (!c) return void res.status(404).json({ error: 'Demande introuvable.' })
    if (c.status !== 'en_attente') return void res.status(409).json({ error: 'Cette demande a déjà été traitée.' })
    const e = getEvent(db, c.event_id)!
    if (e.status !== 'commande' && e.status !== 'en_cours') return void res.status(409).json({ error: 'Le dossier n’est plus au statut Commandé : la demande ne peut plus s’appliquer.' })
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

  r.post('/:id/refuse', (req, res) => {
    const c = pending(String(req.params.id))
    if (!allowed(req, res, c)) return
    const reason = str(req.body?.reason)
    if (!reason) return void res.status(422).json({ error: 'Indiquez le motif du refus : il sera transmis au commercial.' })
    if (reason.length > 500) return void res.status(422).json({ error: 'Le motif est trop long (500 caractères au maximum).' })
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
