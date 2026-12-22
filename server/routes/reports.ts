import express, { Router, type Request, type Response } from 'express'
import { canWriteReport, checkReportFields, checkReportSendable, concernsHr, detectPhotoType, HR_INCIDENTS, INCIDENT_KIND_LABELS, isIncidentKind, MAX_FIELD, MAX_PHOTO_BYTES, MAX_PHOTOS, PHOTO_TYPES, REPORT_READERS, reportAccess, type IncidentKind } from '../../src/domain/reports.ts'
import { requireRole } from '../auth.ts'
import type { Db } from '../db.ts'
import { newId, nowIso } from '../db.ts'
import { getEvent, titleOf, type EventRow } from '../eventData.ts'
import { notify, usersWithRole } from '../notify.ts'
import { deletePhoto, readPhoto, writePhoto } from '../photos.ts'
import { audit } from '../repo.ts'

type Row = { id: string; event_id: string; author_id: string; course: string | null; client_remarks: string | null; gaps: string | null; status: 'brouillon' | 'envoye'; created_at: string; updated_at: string; sent_at: string | null; author: string }
type IncidentRow = { id: string; event_id: string; kind: IncidentKind; body: string; created_at: string; author: string }
type PhotoRow = { id: string; event_id: string; file: string; mime: string; added_by: string }
const SQL = "SELECT r.*, u.first_name || ' ' || u.last_name AS author FROM event_reports r JOIN users u ON u.id = r.author_id"
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)

// US2 et 6.5 : rapports, incidents et photos. Accès (src/domain/reports.ts) : CEO et responsable événementiel lisent tout ; le
// maître d'hôtel, ses événements ; les RH, les seuls incidents qui les concernent ; la facturation, le seul fait que le rapport est
// reçu. Commercial, cuisine et terrain : 403 partout. Aucune donnée financière.
export function reportRoutes(db: Db) {
  const r = Router()
  // 6.2 : un flexi-job qui tient le poste de maître d'hôtel a, pour ses événements, les droits d'un maître d'hôtel sur les rapports.
  r.use((req, _res, next) => {
    const u = req.user
    if (u?.fieldSubtype === 'flexi_job' && db.prepare("SELECT 1 FROM assignments WHERE user_id = ? AND role_on_event = 'maitre_hotel'").get(u.id)) req.user = { ...u, role: 'maitre_hotel', fieldSubtype: null }
    next()
  })
  r.use(requireRole('admin_ceo', 'responsable_evenementiel', 'maitre_hotel', 'rh_logistique', 'facturation'))

  const isAssignedMaitre = (userId: string, eventId: string) => Boolean(db.prepare("SELECT 1 FROM assignments WHERE event_id = ? AND user_id = ? AND role_on_event = 'maitre_hotel'").get(eventId, userId))
  const view = (x: Row) => ({ id: x.id, eventId: x.event_id, status: x.status, course: x.course ?? '', clientRemarks: x.client_remarks ?? '', gaps: x.gaps ?? '', author: x.author, updatedAt: x.updated_at, sentAt: x.sent_at })
  const forEvent = (eventId: string) => db.prepare(`${SQL} WHERE r.event_id = ?`).get(eventId) as Row | undefined
  const incidentsOf = (eventId: string, hrOnly = false) =>
    (db.prepare("SELECT i.*, u.first_name || ' ' || u.last_name AS author FROM event_incidents i JOIN users u ON u.id = i.author_id WHERE i.event_id = ? ORDER BY i.created_at").all(eventId) as IncidentRow[])
      .filter((i) => !hrOnly || concernsHr(i.kind)).map((i) => ({ id: i.id, kind: i.kind, text: i.body, author: i.author, createdAt: i.created_at }))
  const photosOf = (eventId: string, userId: string) => (db.prepare('SELECT id, added_by FROM report_photos WHERE event_id = ? ORDER BY added_at').all(eventId) as { id: string; added_by: string }[]).map((p) => ({ id: p.id, mine: p.added_by === userId }))

  // Charge l'événement et vérifie que l'utilisateur lit ou complète CE rapport (sinon 403, sans rien révéler).
  function context(req: Request, res: Response): { e: EventRow; assigned: boolean } | null {
    const e = getEvent(db, String(req.params.eventId))
    if (!e || !['commande', 'en_cours', 'cloture'].includes(e.status)) {
      res.status(404).json({ error: 'Événement introuvable.' })
      return null
    }
    const access = reportAccess(req.user!.role)
    const assigned = isAssignedMaitre(req.user!.id, e.id)
    if (access !== 'tout' && !(access === 'les_siens' && assigned)) {
      res.status(403).json({ error: access === 'les_siens' ? 'Vous n’êtes pas le maître d’hôtel affecté à cet événement.' : 'Votre rôle n’a pas accès à cette information.' })
      return null
    }
    return { e, assigned }
  }

  const full = (req: Request, c: { e: EventRow; assigned: boolean }) => {
    const rep = forEvent(c.e.id)
    const can = canWriteReport({ role: req.user!.role, assignedAsMaitreHotel: c.assigned, eventStatus: c.e.status, reportStatus: rep?.status ?? null })
    const visible = rep && (c.assigned || rep.status === 'envoye') ? rep : undefined
    const started = c.e.status !== 'commande'
    return {
      report: visible ? view(visible) : null, incidents: incidentsOf(c.e.id), photos: photosOf(c.e.id, req.user!.id),
      canWrite: can.ok, reason: can.ok ? null : can.reason, canAddIncident: started, canAddPhoto: started && (can.ok || req.user!.role !== 'maitre_hotel'),
    }
  }

  r.get('/event/:eventId', (req, res) => {
    const access = reportAccess(req.user!.role)
    const e = getEvent(db, String(req.params.eventId))
    if (e && access === 'recu') return void res.json({ received: forEvent(e.id)?.status === 'envoye' })
    if (e && access === 'incidents') {
      const incidents = incidentsOf(e.id, true)
      if (incidents.length === 0) return void res.status(403).json({ error: 'Aucun incident ne concerne les RH ou la logistique pour cet événement.' })
      return void res.json({ incidents })
    }
    const c = context(req, res)
    if (c) res.json(full(req, c))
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
    const f = { course: text(req.body?.course), client_remarks: text(req.body?.clientRemarks), gaps: text(req.body?.gaps) }
    db.transaction(() => {
      if (rep) db.prepare('UPDATE event_reports SET course=@course, client_remarks=@client_remarks, gaps=@gaps, updated_at=@now WHERE id=@id').run({ ...f, now: nowIso(), id: rep.id })
      else {
        const id = newId()
        db.prepare("INSERT INTO event_reports (id, event_id, author_id, course, client_remarks, gaps, status, created_at, updated_at) VALUES (@id,@event_id,@author,@course,@client_remarks,@gaps,'brouillon',@now,@now)").run({ ...f, id, event_id: c.e.id, author: req.user!.id, now: nowIso() })
        audit(db, 'event_reports', id, c.e.id, 'rapport', null, 'brouillon créé', req.user!.id)
      }
    })()
    res.json(full(req, c))
  })

  // « Envoyer le rapport » : lisible par le CEO et le responsable événementiel, qui sont prévenus. La facturation sait qu'il est reçu.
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
      const n = incidentsOf(c.e.id).length
      notify(db, usersWithRole(db, ...REPORT_READERS), c.e.id, 'rapport', `Rapport d’événement : ${c.e.reference}`, [`${req.user!.firstName} ${req.user!.lastName} a envoyé le rapport de ${titleOf(db, c.e)}.${n ? ` ${n} incident${n > 1 ? 's' : ''} signalé${n > 1 ? 's' : ''}.` : ''}`])
      notify(db, usersWithRole(db, 'facturation'), c.e.id, 'rapport_recu', `Rapport reçu : ${c.e.reference}`, ['Le rapport du maître d’hôtel est arrivé.'])
    })()
    res.json(full(req, c))
  })

  // ---------- Incidents : maître d'hôtel affecté, responsable événementiel et CEO ----------
  r.post('/event/:eventId/incidents', requireRole('maitre_hotel', ...REPORT_READERS), (req, res) => {
    const c = context(req, res)
    if (!c) return
    if (c.e.status === 'commande') return void res.status(409).json({ error: 'Un incident se signale quand l’événement est démarré.' })
    const kind = req.body?.kind
    const body = text(req.body?.text)
    if (!isIncidentKind(kind)) return void res.status(422).json({ error: 'Choisissez la nature de l’incident.' })
    if (!body || body.length > MAX_FIELD) return void res.status(422).json({ error: 'Décrivez l’incident en quelques mots.' })
    db.transaction(() => {
      db.prepare('INSERT INTO event_incidents (id, event_id, kind, body, author_id, created_at) VALUES (?,?,?,?,?,?)').run(newId(), c.e.id, kind, body, req.user!.id, nowIso())
      const to = usersWithRole(db, ...REPORT_READERS, ...(concernsHr(kind) ? ['rh_logistique'] : [])).filter((u) => u !== req.user!.id)
      notify(db, to, c.e.id, 'incident', `Incident (${INCIDENT_KIND_LABELS[kind].toLowerCase()}) : ${c.e.reference}`, [`${titleOf(db, c.e)} : ${body}`])
    })()
    res.status(201).json(full(req, c))
  })

  // ---------- Photos : taille limitée, type vérifié sur le contenu, fichier stocké côté serveur ----------
  r.post('/event/:eventId/photos', requireRole('maitre_hotel', ...REPORT_READERS), express.raw({ type: () => true, limit: MAX_PHOTO_BYTES + 1 }), (req, res) => {
    const c = context(req, res)
    if (!c) return
    if (!full(req, c).canAddPhoto) return void res.status(409).json({ error: 'Les photos s’ajoutent quand l’événement est démarré, avant l’envoi du rapport.' })
    const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)
    if (bytes.length > MAX_PHOTO_BYTES) return void res.status(413).json({ error: 'Cette photo est trop lourde (5 Mo au maximum).' })
    const mime = detectPhotoType(bytes)
    if (!mime) return void res.status(415).json({ error: 'Choisissez une photo au format JPEG, PNG ou WebP.' })
    if ((db.prepare('SELECT COUNT(*) AS n FROM report_photos WHERE event_id = ?').get(c.e.id) as { n: number }).n >= MAX_PHOTOS) return void res.status(409).json({ error: `Un rapport contient ${MAX_PHOTOS} photos au maximum.` })
    const id = newId()
    const file = `${id}.${PHOTO_TYPES[mime]}`
    writePhoto(db, file, bytes)
    db.prepare('INSERT INTO report_photos (id, event_id, file, mime, size, added_by, added_at) VALUES (?,?,?,?,?,?,?)').run(id, c.e.id, file, mime, bytes.length, req.user!.id, nowIso())
    res.status(201).json(full(req, c))
  })

  const photo = (req: Request, res: Response): PhotoRow | null => {
    const p = db.prepare('SELECT * FROM report_photos WHERE id = ?').get(String(req.params.photoId)) as PhotoRow | undefined
    const access = reportAccess(req.user!.role)
    if (p && (access === 'tout' || (access === 'les_siens' && isAssignedMaitre(req.user!.id, p.event_id)))) return p
    res.status(p ? 403 : 404).json({ error: p ? 'Votre rôle n’a pas accès à cette photo.' : 'Photo introuvable.' })
    return null
  }
  r.get('/photos/:photoId', (req, res) => {
    const p = photo(req, res)
    if (!p) return
    const bytes = readPhoto(db, p.file)
    if (!bytes) return void res.status(404).json({ error: 'Photo introuvable.' })
    res.setHeader('Content-Type', p.mime)
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'private, max-age=3600')
    res.send(bytes)
  })
  r.delete('/photos/:photoId', (req, res) => {
    const p = photo(req, res)
    if (!p) return
    if (p.added_by !== req.user!.id || (req.user!.role === 'maitre_hotel' && forEvent(p.event_id)?.status === 'envoye')) return void res.status(409).json({ error: 'Cette photo ne peut plus être retirée.' })
    db.prepare('DELETE FROM report_photos WHERE id = ?').run(p.id)
    deletePhoto(db, p.file)
    res.json({ ok: true })
  })

  // Liste : tout pour le CEO et le responsable événementiel, les siens pour le maître d'hôtel, les incidents concernés pour les RH.
  r.get('/', requireRole('admin_ceo', 'responsable_evenementiel', 'maitre_hotel', 'rh_logistique'), (req, res) => {
    const u = req.user!
    const head = (eventId: string) => {
      const e = getEvent(db, eventId)!
      return { eventId, reference: e.reference, title: titleOf(db, e), eventDate: e.event_date }
    }
    if (reportAccess(u.role) === 'incidents') {
      const ids = (db.prepare(`SELECT DISTINCT i.event_id AS id, e.event_date FROM event_incidents i JOIN events e ON e.id = i.event_id WHERE i.kind IN (${HR_INCIDENTS.map(() => '?').join(',')}) ORDER BY e.event_date DESC LIMIT 100`).all(...HR_INCIDENTS) as { id: string }[]).map((x) => x.id)
      return void res.json(ids.map((id) => ({ ...head(id), report: null, incidents: incidentsOf(id, true), photos: [] })))
    }
    const mine = reportAccess(u.role) === 'les_siens'
    const ids = (db
      .prepare(`SELECT e.id FROM events e LEFT JOIN event_reports r ON r.event_id = e.id WHERE (r.status = 'envoye' OR EXISTS (SELECT 1 FROM event_incidents i WHERE i.event_id = e.id)) ${mine ? "AND EXISTS (SELECT 1 FROM assignments a WHERE a.event_id = e.id AND a.user_id = ? AND a.role_on_event = 'maitre_hotel')" : ''} ORDER BY e.event_date DESC LIMIT 100`)
      .all(...(mine ? [u.id] : [])) as { id: string }[]).map((x) => x.id)
    res.json(ids.map((id) => {
      const rep = forEvent(id)
      return { ...head(id), report: rep && rep.status === 'envoye' ? view(rep) : null, incidents: incidentsOf(id), photos: photosOf(id, u.id) }
    }))
  })

  return r
}
