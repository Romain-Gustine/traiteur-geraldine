import { Router, type Request, type Response } from 'express'
import { canWriteReport, checkReportFields, checkReportSendable, REPORT_READERS } from '../../src/domain/reports.ts'
import { requireRole } from '../auth.ts'
import type { Db } from '../db.ts'
import { newId, nowIso } from '../db.ts'
import { getEvent, titleOf, type EventRow } from '../eventData.ts'
import { notify, usersWithRole } from '../notify.ts'
import { audit } from '../repo.ts'

type Row = { id: string; event_id: string; author_id: string; course: string | null; incidents: string | null; client_remarks: string | null; gaps: string | null; status: 'brouillon' | 'envoye'; created_at: string; updated_at: string; sent_at: string | null; author: string }
const SQL = "SELECT r.*, u.first_name || ' ' || u.last_name AS author FROM event_reports r JOIN users u ON u.id = r.author_id"
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)

// US2 : rapport d'événement. Le maître d'hôtel affecté le rédige (brouillon, puis envoi) ; une fois envoyé, il est lisible par
// commercial, rh_logistique, admin_ceo et facturation, et notifié à ces rôles. Aucune donnée financière dans ce module.
export function reportRoutes(db: Db) {
  const r = Router()
  r.use(requireRole('maitre_hotel', ...REPORT_READERS))

  const isAssignedMaitre = (userId: string, eventId: string) => Boolean(db.prepare("SELECT 1 FROM assignments WHERE event_id = ? AND user_id = ? AND role_on_event = 'maitre_hotel'").get(eventId, userId))
  const view = (x: Row) => ({ id: x.id, eventId: x.event_id, status: x.status, course: x.course ?? '', incidents: x.incidents ?? '', clientRemarks: x.client_remarks ?? '', gaps: x.gaps ?? '', author: x.author, updatedAt: x.updated_at, sentAt: x.sent_at })
  const forEvent = (eventId: string) => db.prepare(`${SQL} WHERE r.event_id = ?`).get(eventId) as Row | undefined

  // Charge l'événement et vérifie le droit d'accès au rapport (maître d'hôtel : seulement ses événements).
  function context(req: Request, res: Response): { e: EventRow; assigned: boolean } | null {
    const e = getEvent(db, String(req.params.eventId))
    if (!e || !['commande', 'en_cours', 'cloture'].includes(e.status)) {
      res.status(404).json({ error: 'Événement introuvable.' })
      return null
    }
    const assigned = isAssignedMaitre(req.user!.id, e.id)
    if (req.user!.role === 'maitre_hotel' && !assigned) {
      res.status(403).json({ error: 'Vous n’êtes pas le maître d’hôtel affecté à cet événement.' })
      return null
    }
    return { e, assigned }
  }

  // Lecture : l'auteur voit son brouillon ; les rôles de bureau ne voient que les rapports ENVOYÉS.
  r.get('/event/:eventId', (req, res) => {
    const c = context(req, res)
    if (!c) return
    const rep = forEvent(c.e.id)
    const visible = rep && (req.user!.role === 'maitre_hotel' || rep.status === 'envoye') ? rep : undefined
    const can = canWriteReport({ role: req.user!.role, assignedAsMaitreHotel: c.assigned, eventStatus: c.e.status, reportStatus: rep?.status ?? null })
    res.json({ report: visible ? view(visible) : null, canWrite: can.ok, reason: can.ok ? null : can.reason })
  })

  // Brouillon enregistrable (création ou mise à jour).
  r.put('/event/:eventId', requireRole('maitre_hotel'), (req, res) => {
    const c = context(req, res)
    if (!c) return
    const rep = forEvent(c.e.id)
    const can = canWriteReport({ role: req.user!.role, assignedAsMaitreHotel: c.assigned, eventStatus: c.e.status, reportStatus: rep?.status ?? null })
    if (!can.ok) return void res.status(409).json({ error: can.reason })
    const check = checkReportFields(req.body ?? {})
    if (!check.ok) return void res.status(422).json({ error: check.reason })
    const f = { course: text(req.body?.course), incidents: text(req.body?.incidents), client_remarks: text(req.body?.clientRemarks), gaps: text(req.body?.gaps) }
    db.transaction(() => {
      if (rep) db.prepare('UPDATE event_reports SET course=@course, incidents=@incidents, client_remarks=@client_remarks, gaps=@gaps, updated_at=@now WHERE id=@id').run({ ...f, now: nowIso(), id: rep.id })
      else {
        const id = newId()
        db.prepare("INSERT INTO event_reports (id, event_id, author_id, course, incidents, client_remarks, gaps, status, created_at, updated_at) VALUES (@id,@event_id,@author,@course,@incidents,@client_remarks,@gaps,'brouillon',@now,@now)").run({ ...f, id, event_id: c.e.id, author: req.user!.id, now: nowIso() })
        audit(db, 'event_reports', id, c.e.id, 'rapport', null, 'brouillon créé', req.user!.id)
      }
    })()
    res.json({ report: view(forEvent(c.e.id)!) })
  })

  // « Envoyer le rapport » : visible ensuite par le bureau, qui est notifié.
  r.post('/event/:eventId/send', requireRole('maitre_hotel'), (req, res) => {
    const c = context(req, res)
    if (!c) return
    const rep = forEvent(c.e.id)
    if (!rep) return void res.status(409).json({ error: 'Enregistrez d’abord le brouillon du rapport.' })
    const can = canWriteReport({ role: req.user!.role, assignedAsMaitreHotel: c.assigned, eventStatus: c.e.status, reportStatus: rep.status })
    if (!can.ok) return void res.status(409).json({ error: can.reason })
    const sendable = checkReportSendable({ course: rep.course ?? '' })
    if (!sendable.ok) return void res.status(422).json({ error: sendable.reason })
    db.transaction(() => {
      db.prepare("UPDATE event_reports SET status = 'envoye', sent_at = ?, updated_at = ? WHERE id = ?").run(nowIso(), nowIso(), rep.id)
      audit(db, 'event_reports', rep.id, c.e.id, 'rapport', 'brouillon', 'envoyé', req.user!.id)
      notify(db, usersWithRole(db, ...REPORT_READERS), c.e.id, 'rapport', `Rapport d’événement : ${c.e.reference}`, [`${req.user!.firstName} ${req.user!.lastName} a envoyé le rapport de ${titleOf(db, c.e)}.${rep.incidents ? ' Des incidents sont signalés.' : ''}`])
    })()
    res.json({ report: view(forEvent(c.e.id)!) })
  })

  // Liste des rapports envoyés (bureau).
  r.get('/', requireRole(...REPORT_READERS), (_req, res) => {
    const rows = db.prepare(`${SQL} WHERE r.status = 'envoye' ORDER BY r.sent_at DESC LIMIT 100`).all() as Row[]
    res.json(rows.map((x) => {
      const e = getEvent(db, x.event_id)!
      return { ...view(x), reference: e.reference, title: titleOf(db, e), eventDate: e.event_date, hasIncidents: Boolean(x.incidents) }
    }))
  })

  return r
}
