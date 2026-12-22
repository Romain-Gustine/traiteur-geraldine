import { Router, type Request, type Response } from 'express'
import { isFullyCovered } from '../../src/domain/assignments.ts'
import { CHECKLISTS, departureWarning, type ChecklistId } from '../../src/domain/checklists.ts'
import { addDays } from '../../src/domain/dates.ts'
import { todayIso } from '../../src/domain/format.ts'
import { canValidateProposal, PROPOSAL_DOMAINS, type ProposalDomain } from '../../src/domain/proposals.ts'
import { ALL_ROLES, FOLLOWERS, requireRole } from '../auth.ts'
import type { Db } from '../db.ts'
import { nowIso } from '../db.ts'
import { coverageForEvent, getEvent, titleOf, type EventRow } from '../eventData.ts'
import { loadItemNeeds, loadNeeds } from '../feasibility.ts'
import { canCheck, checklistsOf, dishesOf, kitchenProgressOf, materials, notesOf, proposalsOf, proposalStatuses, saveNeeds, setCheck, validateProposal } from '../ops.ts'
import { audit } from '../repo.ts'

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

// 6.3, 6.5, 6.7 : suivi opérationnel d'un événement. Aucun montant : ces routes sont ouvertes à des rôles sans accès financier.
export function opsRoutes(db: Db) {
  const r = Router()
  r.use(requireRole(...ALL_ROLES))

  const OPEN = ['commande', 'en_cours', 'cloture']
  // Employé de terrain et maître d'hôtel : seulement leurs événements. Un dossier au stade Devis reste entre CEO et commercial.
  function readable(req: Request, res: Response): EventRow | null {
    const e = getEvent(db, String(req.params.id))
    const manager = req.user!.role === 'admin_ceo' || req.user!.role === 'commercial'
    if (!e || !(OPEN.includes(e.status) || (manager && e.status === 'devis'))) {
      res.status(404).json({ error: 'Événement introuvable, ou pas encore commandé.' })
      return null
    }
    if (['employe_terrain', 'maitre_hotel'].includes(req.user!.role) && !db.prepare('SELECT 1 FROM assignments WHERE event_id = ? AND user_id = ?').get(e.id, req.user!.id)) {
      res.status(403).json({ error: 'Vous n’êtes pas affecté à cet événement.' })
      return null
    }
    return e
  }

  const detail = (e: EventRow, req: Request) => {
    const lists = checklistsOf(db, e, req.user!)
    const soon = e.event_date !== null && e.event_date <= addDays(todayIso(), 1)
    const field = req.user!.role === 'employe_terrain'
    return {
      proposals: field ? null : proposalsOf(db, e, req.user!),
      checklists: lists,
      warning: (e.status === 'commande' || e.status === 'en_cours') && soon ? departureWarning(lists) : null,
      notes: field ? [] : notesOf(db, e.id, req.user!.id),
      kitchen: e.event_date === todayIso() ? kitchenProgressOf(db, e, dishesOf(db, e.event_date)) : null,
    }
  }

  // Suivi des événements : les 14 prochains jours, avec l'avancement de chaque équipe.
  r.get('/events', requireRole(...FOLLOWERS), (_req, res) => {
    const today = todayIso()
    const rows = db.prepare("SELECT * FROM events WHERE status IN ('commande','en_cours') AND event_date BETWEEN ? AND ? ORDER BY event_date, start_time").all(today, addDays(today, 14)) as EventRow[]
    const dishes = dishesOf(db, today)
    const count = (sql: string, id: string) => (db.prepare(sql).get(id) as { n: number }).n
    res.json(rows.map((e) => {
      const lists = checklistsOf(db, e, _req.user!)
      return {
        id: e.id, reference: e.reference, title: titleOf(db, e), status: e.status, eventDate: e.event_date, startTime: e.start_time, endTime: e.end_time, location: e.location, guestCount: e.guest_count,
        proposals: proposalStatuses(db, e.id), staffed: isFullyCovered(coverageForEvent(db, e)),
        checklists: lists.map(({ id, done, total, complete }) => ({ id, done, total, complete })),
        kitchen: e.event_date === today ? kitchenProgressOf(db, e, dishes) : null,
        changesPending: count("SELECT COUNT(*) AS n FROM change_requests WHERE event_id = ? AND status = 'en_attente'", e.id),
        unreadNotes: count('SELECT COUNT(*) AS n FROM event_notes WHERE event_id = ? AND read_at IS NULL', e.id),
      }
    }))
  })

  // Personnes qu'on peut désigner pour lire une note (jamais un employé de terrain).
  r.get('/readers', requireRole('admin_ceo', 'commercial'), (_req, res) => {
    const rows = db.prepare("SELECT id, first_name, last_name, role FROM users WHERE role <> 'employe_terrain' ORDER BY role, last_name").all() as { id: string; first_name: string; last_name: string; role: string }[]
    res.json(rows.map((u) => ({ id: u.id, name: `${u.first_name} ${u.last_name}`, role: u.role })))
  })

  r.get('/events/:id', (req, res) => {
    const e = readable(req, res)
    if (e) res.json(detail(e, req))
  })

  // « Valider la proposition » : telle quelle ou corrigée.
  r.post('/events/:id/proposals/:domain', (req, res) => {
    const d = String(req.params.domain) as ProposalDomain
    if (!PROPOSAL_DOMAINS.includes(d)) return void res.status(404).json({ error: 'Proposition inconnue.' })
    if (!canValidateProposal(req.user!.role, d)) return void res.status(403).json({ error: 'Votre rôle ne valide pas cette proposition.' })
    const e = readable(req, res)
    if (!e) return
    if (e.status === 'cloture') return void res.status(409).json({ error: 'L’événement est clôturé.' })
    const body = (req.body ?? {}) as { needs?: Record<string, unknown>; vehicule?: unknown; items?: { itemId: string; quantity: unknown }[]; readyTime?: unknown }
    const needs = { ...loadNeeds(db, e).needs }
    const current = loadItemNeeds(db, e.id)
    const int = (v: unknown) => (Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 200 ? Number(v) : null)
    let readyTime: string | null = null
    let items = Object.entries(current).map(([itemId, quantity]) => ({ itemId, quantity }))
    if (d === 'rh') {
      for (const k of ['serveur', 'cuisinier', 'chauffeur'] as const) {
        const v = int(body.needs?.[k])
        if (v === null) return void res.status(422).json({ error: 'Indiquez des nombres entiers entre 0 et 200.' })
        needs[k] = v
      }
    } else if (d === 'logistique') {
      const v = int(body.vehicule)
      if (v === null) return void res.status(422).json({ error: 'Indiquez un nombre de véhicules entre 0 et 200.' })
      needs.vehicule = v
      const mats = materials(db).filter((m) => m.kind === 'materiel')
      const next = (body.items ?? []).map((i) => ({ itemId: String(i.itemId), quantity: Number(i.quantity) }))
      if (next.some((i) => !Number.isFinite(i.quantity) || i.quantity < 0 || !mats.some((m) => m.id === i.itemId))) return void res.status(422).json({ error: 'Indiquez une quantité valide pour chaque article.' })
      items = [...items.filter((i) => !mats.some((m) => m.id === i.itemId)), ...next]
    } else {
      if (typeof body.readyTime !== 'string' || !TIME.test(body.readyTime)) return void res.status(422).json({ error: 'Indiquez l’heure à laquelle les plats doivent être prêts.' })
      readyTime = body.readyTime
    }
    db.transaction(() => {
      if (d !== 'cuisine') saveNeeds(db, e, needs, items, req.user!.id)
      validateProposal(db, e.id, d, readyTime, req.user!)
    })()
    res.json(detail(e, req))
  })

  r.post('/events/:id/checklists/:list', (req, res) => {
    const list = String(req.params.list) as ChecklistId
    if (!CHECKLISTS.includes(list)) return void res.status(404).json({ error: 'Liste inconnue.' })
    const e = readable(req, res)
    if (!e) return
    if (!canCheck(db, list, e, req.user!)) return void res.status(403).json({ error: 'Cette liste est cochée par l’équipe concernée.' })
    if (!setCheck(db, e.id, list, String(req.body?.key), req.body?.checked === true, req.user!.id)) return void res.status(404).json({ error: 'Cette ligne n’existe plus.' })
    res.json(detail(e, req))
  })

  // Seule la personne désignée marque la note « lue ».
  r.post('/notes/:id/read', (req, res) => {
    const n = db.prepare('SELECT id, event_id, reader_id, read_at FROM event_notes WHERE id = ?').get(String(req.params.id)) as { id: string; event_id: string; reader_id: string; read_at: string | null } | undefined
    if (!n || n.reader_id !== req.user!.id) return void res.status(404).json({ error: 'Cette note ne vous est pas adressée.' })
    if (!n.read_at) {
      db.transaction(() => {
        db.prepare('UPDATE event_notes SET read_at = ? WHERE id = ?').run(nowIso(), n.id)
        audit(db, 'event_notes', n.id, n.event_id, 'note', 'à lire', 'lue', req.user!.id)
      })()
    }
    res.json({ ok: true })
  })
  return r
}
