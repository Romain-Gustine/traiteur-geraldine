import { Router } from 'express'
import { canCancel, canDecide, checkAbsenceInput, periodsOverlap, type AbsenceStatus } from '../../src/domain/absences.ts'
import { formatDayMonth } from '../../src/domain/format.ts'
import { ALL_ROLES, HR, requireRole } from '../auth.ts'
import type { Db } from '../db.ts'
import { newId, nowIso } from '../db.ts'
import { notify, usersWithRole } from '../notify.ts'
import { audit } from '../repo.ts'

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)

type Row = {
  id: string; user_id: string; start_date: string; end_date: string; type: string; status: AbsenceStatus; comment: string | null
  requested_by: string | null; created_at: string; decided_by: string | null; decided_at: string | null; decision_reason: string | null
  first_name: string; last_name: string; field_subtype: string | null; role: string
}

const SQL = `SELECT a.*, u.first_name, u.last_name, u.field_subtype, u.role FROM absences a JOIN users u ON u.id = a.user_id`

// US3 : absences. Chaque employé voit et gère SES demandes ; les RH (rh_logistique, admin_ceo) voient et décident celles de tous.
// Aucune donnée commerciale ni financière dans ce module.
export function absenceRoutes(db: Db) {
  const r = Router()
  r.use(requireRole(...ALL_ROLES))

  const view = (a: Row) => ({
    id: a.id, userId: a.user_id, name: `${a.first_name} ${a.last_name}`, fieldSubtype: a.field_subtype, role: a.role,
    startDate: a.start_date, endDate: a.end_date, type: a.type, status: a.status, comment: a.comment,
    onBehalf: a.requested_by !== null && a.requested_by !== a.user_id, createdAt: a.created_at, decidedAt: a.decided_at, decisionReason: a.decision_reason,
  })
  const userOf = (id: string) => db.prepare('SELECT id, first_name, last_name, role, field_subtype FROM users WHERE id = ?').get(id) as { id: string; first_name: string; last_name: string; role: string; field_subtype: string | null } | undefined

  // 6.2 : blocage ferme. Dès qu'un congé est validé, la personne quitte les affectations et les jours planifiés de la période ;
  // les RH sont prévenues de ce qu'il faut remplacer.
  const release = (p: { userId: string; name: string; from: string; to: string }, actorId: string): string[] => {
    const taken = db.prepare("SELECT s.id, s.event_id, s.role_on_event, e.reference, e.event_date FROM assignments s JOIN events e ON e.id = s.event_id WHERE s.user_id = ? AND e.status IN ('commande','en_cours') AND e.event_date BETWEEN ? AND ? ORDER BY e.event_date").all(p.userId, p.from, p.to) as { id: string; event_id: string; role_on_event: string; reference: string; event_date: string }[]
    for (const a of taken) {
      db.prepare('DELETE FROM assignments WHERE id = ?').run(a.id)
      audit(db, 'assignments', a.id, a.event_id, 'affectation', `${p.name} (${a.role_on_event})`, 'retirée : congé validé', actorId)
    }
    db.prepare('DELETE FROM work_shifts WHERE user_id = ? AND day BETWEEN ? AND ?').run(p.userId, p.from, p.to)
    const lines = taken.map((a) => `${p.name} a été retiré(e) de ${a.reference} le ${formatDayMonth(a.event_date)} : remplacez cette personne.`)
    if (lines.length > 0) notify(db, usersWithRole(db, 'rh_logistique'), null, 'remplacement', 'Personne à remplacer', lines)
    return lines
  }

  // Mes demandes.
  r.get('/mine', (req, res) => {
    const rows = db.prepare(`${SQL} WHERE a.user_id = ? ORDER BY a.start_date DESC, a.created_at DESC LIMIT 100`).all(req.user!.id) as Row[]
    res.json(rows.map(view))
  })

  // Nouvelle demande. Un employé encode pour lui ; rh_logistique et admin_ceo peuvent encoder POUR LE COMPTE d'un employé
  // (réponse à la contradiction du backlog) : l'absence est alors validée tout de suite par eux.
  r.post('/', (req, res) => {
    const forUser = str(req.body?.userId)
    const onBehalf = Boolean(forUser) && forUser !== req.user!.id
    if (onBehalf && !HR.includes(req.user!.role)) return void res.status(403).json({ error: 'Seuls les RH peuvent encoder une absence pour le compte d’un employé.' })
    const target = userOf(onBehalf ? forUser! : req.user!.id)
    if (!target) return void res.status(422).json({ error: 'Cet employé n’existe pas.' })
    const input = { startDate: String(req.body?.startDate ?? ''), endDate: String(req.body?.endDate ?? ''), type: String(req.body?.type ?? ''), comment: str(req.body?.comment) }
    const check = checkAbsenceInput(input, target.field_subtype === 'flexi_job')
    if (!check.ok) return void res.status(422).json({ error: check.reason })
    const clash = (db.prepare("SELECT start_date, end_date FROM absences WHERE user_id = ? AND type = ? AND status IN ('demandee','validee')").all(target.id, input.type) as { start_date: string; end_date: string }[]).find((x) =>
      periodsOverlap({ startDate: x.start_date, endDate: x.end_date }, input),
    )
    if (clash) return void res.status(409).json({ error: `Une demande du même type existe déjà du ${formatDayMonth(clash.start_date)} au ${formatDayMonth(clash.end_date)} : annulez-la ou choisissez d’autres dates.` })

    const id = newId()
    const now = nowIso()
    db.transaction(() => {
      db.prepare(
        'INSERT INTO absences (id, user_id, start_date, end_date, type, status, comment, requested_by, created_at, decided_by, decided_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      ).run(id, target.id, input.startDate, input.endDate, input.type, onBehalf ? 'validee' : 'demandee', input.comment, req.user!.id, now, onBehalf ? req.user!.id : null, onBehalf ? now : null)
      if (onBehalf && input.type !== 'disponibilite') release({ userId: target.id, name: `${target.first_name} ${target.last_name}`, from: input.startDate, to: input.endDate }, req.user!.id)
      if (onBehalf) notify(db, [target.id], null, 'absence', 'Absence enregistrée par les RH', [`Une absence a été encodée pour vous du ${formatDayMonth(input.startDate)} au ${formatDayMonth(input.endDate)} (${input.type}).`])
      else {
        const hr = (db.prepare("SELECT id FROM users WHERE role = 'rh_logistique'").all() as { id: string }[]).map((x) => x.id)
        notify(db, hr, null, 'absence_demande', 'Nouvelle demande d’absence', [`${target.first_name} ${target.last_name} : du ${formatDayMonth(input.startDate)} au ${formatDayMonth(input.endDate)} (${input.type}). Ouvrez « Absences à valider ».`])
      }
    })()
    res.status(201).json(view(db.prepare(`${SQL} WHERE a.id = ?`).get(id) as Row))
  })

  // Annuler MA demande tant qu'elle n'est pas validée.
  r.post('/:id/cancel', (req, res) => {
    const a = db.prepare(`${SQL} WHERE a.id = ?`).get(req.params.id) as Row | undefined
    if (!a || a.user_id !== req.user!.id) return void res.status(404).json({ error: 'Demande introuvable.' })
    if (!canCancel(a.status)) return void res.status(409).json({ error: 'Cette demande ne peut plus être annulée : elle a déjà été traitée.' })
    db.prepare("UPDATE absences SET status = 'annulee' WHERE id = ?").run(a.id)
    res.json({ ok: true })
  })

  // ---------- Vue RH ----------
  const hr = requireRole(...HR)

  // Liste pour la validation (par défaut les demandes en attente ; ?status=toutes pour l'historique).
  r.get('/', hr, (req, res) => {
    const all = req.query.status === 'toutes'
    const rows = db.prepare(`${SQL} ${all ? '' : "WHERE a.status = 'demandee'"} ORDER BY a.status = 'demandee' DESC, a.start_date LIMIT 200`).all() as Row[]
    res.json(rows.map(view))
  })

  // Personnel pour lequel les RH peuvent encoder une absence.
  r.get('/employees', hr, (_req, res) => {
    const rows = db.prepare('SELECT id, first_name, last_name, role, field_subtype FROM users ORDER BY last_name, first_name').all() as { id: string; first_name: string; last_name: string; role: string; field_subtype: string | null }[]
    res.json(rows.map((u) => ({ id: u.id, name: `${u.first_name} ${u.last_name}`, role: u.role, fieldSubtype: u.field_subtype })))
  })

  const decide = (req: import('express').Request, res: import('express').Response, status: 'validee' | 'refusee') => {
    const a = db.prepare(`${SQL} WHERE a.id = ?`).get(req.params.id) as Row | undefined
    if (!a) return void res.status(404).json({ error: 'Demande introuvable.' })
    if (!canDecide(a.status)) return void res.status(409).json({ error: 'Cette demande a déjà été traitée.' })
    const reason = str(req.body?.reason)
    if (status === 'refusee' && !reason) return void res.status(422).json({ error: 'Indiquez le motif du refus : il sera transmis à l’employé.' })
    if ((reason ?? '').length > 500) return void res.status(422).json({ error: 'Le motif est trop long (500 caractères au maximum).' })
    let warnings: string[] = []
    db.transaction(() => {
      db.prepare('UPDATE absences SET status = ?, decided_by = ?, decided_at = ?, decision_reason = ? WHERE id = ?').run(status, req.user!.id, nowIso(), reason, a.id)
      if (status === 'validee' && a.type !== 'disponibilite') warnings = release({ userId: a.user_id, name: `${a.first_name} ${a.last_name}`, from: a.start_date, to: a.end_date }, req.user!.id)
      notify(db, [a.user_id], null, 'absence', status === 'validee' ? 'Absence validée' : 'Absence refusée', [
        `Votre demande du ${formatDayMonth(a.start_date)} au ${formatDayMonth(a.end_date)} a été ${status === 'validee' ? 'validée' : 'refusée'}.`,
        ...(reason ? [`Motif : ${reason}`] : []),
      ])
    })()
    res.json({ ok: true, warnings })
  }
  r.post('/:id/validate', hr, (req, res) => decide(req, res, 'validee'))
  r.post('/:id/refuse', hr, (req, res) => decide(req, res, 'refusee'))

  return r
}
