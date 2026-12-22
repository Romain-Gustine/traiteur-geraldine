import { Router, type Request, type Response } from 'express'
import { missingText } from '../../src/domain/assignments.ts'
import { CHECKLISTS, canCheckList, departureWarning, type ChecklistId } from '../../src/domain/checklists.ts'
import { addDays } from '../../src/domain/dates.ts'
import { todayIso } from '../../src/domain/format.ts'
import { OPERATIONS, requireRole } from '../auth.ts'
import type { Db } from '../db.ts'
import { nowIso } from '../db.ts'
import { assignmentsOf, coverageForEvent, getEvent, titleOf, type EventRow } from '../eventData.ts'
import { canCheck, checklistsOf, departureOf, materialOf, setCheck } from '../ops.ts'
import { notify, usersWithRole } from '../notify.ts'
import { audit } from '../repo.ts'

// 6.5 et 6.8 : suivi des événements, départs et matériel. Aucun montant : ces routes sont ouvertes à des rôles sans accès financier.
export function opsRoutes(db: Db) {
  const r = Router()

  const nameOf = (id: string | null) => (id ? ((db.prepare("SELECT first_name || ' ' || last_name AS n FROM users WHERE id = ?").get(id) as { n: string } | undefined)?.n ?? null) : null)
  const brief = (e: EventRow) => ({
    id: e.id, reference: e.reference, title: titleOf(db, e), status: e.status, eventDate: e.event_date, startTime: e.start_time, endTime: e.end_time, location: e.location,
    departure: departureOf(db, e.start_time), departedAt: e.departed_at, departedBy: nameOf(e.departed_by), departureNote: e.departure_note,
  })

  // Suivi des événements : les 14 prochains jours, avec ce qui manque à chacun.
  r.get('/events', requireRole('admin_ceo', 'responsable_evenementiel'), (req, res) => {
    const today = todayIso()
    const rows = db.prepare("SELECT * FROM events WHERE status IN ('commande','en_cours') AND event_date BETWEEN ? AND ? ORDER BY event_date, start_time").all(today, addDays(today, 14)) as EventRow[]
    res.json(rows.map((e) => ({
      ...brief(e), guestCount: e.guest_count, missing: missingText(coverageForEvent(db, e)),
      maitreHotel: assignmentsOf(db, e.id).find((a) => a.role === 'maitre_hotel')?.name ?? null,
      checklists: checklistsOf(db, e, req.user!).map(({ id, done, total, complete }) => ({ id, done, total, complete })),
      changesPending: (db.prepare("SELECT COUNT(*) AS n FROM change_requests WHERE event_id = ? AND status = 'en_attente'").get(e.id) as { n: number }).n,
    })))
  })

  // ---------- Départs : les deux listes obligatoires, en accès direct ----------
  const departure = (e: EventRow, req: Request) => {
    const checklists = checklistsOf(db, e, req.user!)
    return { ...brief(e), checklists, warning: e.departed_at ? null : departureWarning(checklists), canDepart: !e.departed_at && ['admin_ceo', 'rh_logistique', 'responsable_evenementiel'].includes(req.user!.role) }
  }
  r.get('/departures', requireRole(...OPERATIONS), (req, res) => {
    const today = todayIso()
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.day)) ? String(req.query.day) : today
    const rows = db.prepare("SELECT * FROM events WHERE status IN ('commande','en_cours') AND event_date = ? ORDER BY start_time").all(day) as EventRow[]
    res.json({ day, today, departures: rows.map((e) => departure(e, req)) })
  })

  const open = (req: Request, res: Response): EventRow | null => {
    const e = getEvent(db, String(req.params.id))
    if (e && ['commande', 'en_cours'].includes(e.status)) return e
    res.status(404).json({ error: 'Événement introuvable, ou pas encore commandé.' })
    return null
  }

  r.post('/events/:id/checklists/:list', requireRole(...OPERATIONS), (req, res) => {
    const list = String(req.params.list) as ChecklistId
    if (!CHECKLISTS.includes(list)) return void res.status(404).json({ error: 'Liste inconnue.' })
    if (!canCheckList(req.user!.role, list)) return void res.status(403).json({ error: 'Cette liste est cochée par l’équipe concernée.' })
    const e = open(req, res)
    if (!e) return
    if (!canCheck(list, e, req.user!)) return void res.status(409).json({ error: 'Le départ a déjà eu lieu : la liste ne se modifie plus.' })
    if (!setCheck(db, e.id, list, String(req.body?.key), req.body?.checked === true, req.user!.id)) return void res.status(404).json({ error: 'Cette ligne n’existe plus.' })
    res.json(departure(e, req))
  })

  // Départ de la cuisine centrale. Avec une liste incomplète, il faut confirmer : l'avertissement reste visible et le CEO, le
  // responsable événementiel et le maître d'hôtel sont prévenus.
  r.post('/events/:id/depart', requireRole('admin_ceo', 'rh_logistique', 'responsable_evenementiel', 'employe_terrain'), (req, res) => {
    const e = open(req, res)
    if (!e) return
    const u = req.user!
    if (u.role === 'employe_terrain' && !db.prepare("SELECT 1 FROM assignments WHERE event_id = ? AND user_id = ? AND role_on_event = 'chauffeur'").get(e.id, u.id)) return void res.status(403).json({ error: 'Seul le chauffeur de cette livraison peut indiquer son départ.' })
    if (e.departed_at) return void res.status(409).json({ error: 'Ce départ est déjà enregistré.' })
    if (e.event_date !== todayIso()) return void res.status(409).json({ error: 'Le départ s’enregistre le jour même.' })
    const warning = departureWarning(checklistsOf(db, e, u))
    if (warning && req.body?.confirm !== true) return void res.status(409).json({ error: `${warning}. Terminez les contrôles, ou confirmez le départ.`, warning })
    db.transaction(() => {
      db.prepare('UPDATE events SET departed_at = ?, departed_by = ?, departure_note = ?, updated_at = ? WHERE id = ?').run(nowIso(), u.id, warning, nowIso(), e.id)
      audit(db, 'events', e.id, e.id, 'depart', null, warning ? `parti — ${warning}` : 'parti, listes complètes', u.id)
      if (warning) {
        const maitres = assignmentsOf(db, e.id).filter((a) => a.role === 'maitre_hotel').map((a) => a.userId!)
        notify(db, [...usersWithRole(db, 'admin_ceo', 'responsable_evenementiel'), ...maitres].filter((x) => x !== u.id), e.id, 'depart_incomplet', `Départ avec une liste incomplète : ${e.reference}`, [`${titleOf(db, e)}. ${warning}.`])
      }
    })()
    if (u.role === 'employe_terrain') return void res.json({ ok: true, warning })
    res.json(departure(getEvent(db, e.id)!, req))
  })

  // ---------- Matériel : liste à préparer et disponibilité, jour par jour ----------
  r.get('/material', requireRole('admin_ceo', 'rh_logistique'), (_req, res) => {
    const today = todayIso()
    res.json({ today, days: Array.from({ length: 14 }, (_, i) => addDays(today, i)).map((day) => ({ day, items: materialOf(db, day) })) })
  })
  return r
}
