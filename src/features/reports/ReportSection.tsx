import { useCallback, useEffect, useState } from 'react'
import { Send } from 'lucide-react'
import { ApiError } from '../../data/http'
import { getReport, saveReportDraft, sendReport, type ReportAccess } from '../../data/reports'
import { formatDateTime } from '../../domain/format'
import { REPORT_FIELDS, REPORT_READERS, type ReportFields } from '../../domain/reports'
import type { EventStatus } from '../../domain/statuses'
import { Badge, Button, Card, ConfirmModal, Textarea, useToast } from '../../ui'
import { useAuth } from '../auth/AuthContext'

const empty: ReportFields = { course: '', incidents: '', clientRemarks: '', gaps: '' }

export function ReportView({ r }: { r: ReportFields & { author: string; sentAt: string | null } }) {
  return (
    <dl className="space-y-4">
      {REPORT_FIELDS.map((f) => (
        <div key={f.key}>
          <dt className="font-semibold">{f.label}</dt>
          <dd className="whitespace-pre-line text-lg">{r[f.key] || '—'}</dd>
        </div>
      ))}
      <p className="text-sm text-muted">Rédigé par {r.author}{r.sentAt ? `, envoyé le ${formatDateTime(r.sentAt)}` : ''}</p>
    </dl>
  )
}

// US2 : rapport d'événement sur la fiche. Le maître d'hôtel affecté le rédige (brouillon, puis « Envoyer le rapport ») quand
// l'événement est En cours ou Clôturé ; les rôles de bureau lisent le rapport envoyé. Saisie confortable sur mobile.
export function ReportSection({ eventId, status, assignedMaitreHotel = false }: { eventId: string; status: EventStatus; assignedMaitreHotel?: boolean }) {
  const toast = useToast()
  const { profile } = useAuth()
  // Le serveur refuse (403) les rôles sans accès : on ne les interroge même pas (pas de requête inutile ni d'erreur en console).
  const allowed = Boolean(profile) && ((REPORT_READERS as readonly string[]).includes(profile!.role) || (profile!.role === 'maitre_hotel' && assignedMaitreHotel))
  const [access, setAccess] = useState<ReportAccess | null | undefined>(undefined)
  const [form, setForm] = useState<ReportFields>(empty)
  const [busy, setBusy] = useState<'save' | 'send' | null>(null)
  const [confirm, setConfirm] = useState(false)

  const load = useCallback(async () => {
    if (!allowed) return setAccess(null)
    const a = await getReport(eventId).catch(() => null)
    setAccess(a)
    if (a?.report) setForm({ course: a.report.course, incidents: a.report.incidents, clientRemarks: a.report.clientRemarks, gaps: a.report.gaps })
  }, [eventId, allowed])
  useEffect(() => {
    void load()
  }, [load, status])

  if (access === undefined) return <p>Chargement…</p>
  if (!access) return null
  if (status !== 'en_cours' && status !== 'cloture') return null
  const rep = access.report
  if (!access.canWrite && !rep) {
    // Lecteur sans rapport envoyé : on le dit, sans bruit. L'auteur qui ne peut pas écrire voit la raison.
    return <Card title="Rapport d’événement"><p>{access.reason?.startsWith('Seul le maître') ? 'Aucun rapport n’a encore été envoyé pour cet événement.' : (access.reason ?? 'Aucun rapport.')}</p></Card>
  }

  const save = async () => {
    setBusy('save')
    try {
      await saveReportDraft(eventId, form)
      toast.success('Le brouillon du rapport est enregistré.')
      await load()
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Le brouillon n’a pas pu être enregistré. Réessayez.')
    } finally {
      setBusy(null)
    }
  }
  const send = async () => {
    setConfirm(false)
    setBusy('send')
    try {
      await saveReportDraft(eventId, form)
      await sendReport(eventId)
      toast.success('Le rapport est envoyé : le bureau en est prévenu.')
      await load()
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Le rapport n’a pas pu être envoyé. Réessayez.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card title="Rapport d’événement" actions={rep ? <Badge tone={rep.status === 'envoye' ? 'ok' : 'warn'}>{rep.status === 'envoye' ? 'Envoyé' : 'Brouillon'}</Badge> : undefined}>
      {access.canWrite ? (
        <div className="space-y-5">
          {REPORT_FIELDS.map((f) => (
            <Textarea key={f.key} label={f.label} hint={f.hint} rows={3} value={form[f.key]} maxLength={4000} onChange={(e) => setForm((s) => ({ ...s, [f.key]: e.target.value }))} />
          ))}
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button loading={busy === 'save'} onClick={save}>Enregistrer le brouillon</Button>
            <Button variant="primary" icon={<Send className="h-5 w-5" aria-hidden />} loading={busy === 'send'} onClick={() => setConfirm(true)}>Envoyer le rapport</Button>
          </div>
        </div>
      ) : (
        rep && <ReportView r={rep} />
      )}
      <ConfirmModal
        open={confirm}
        title="Envoyer le rapport ?"
        message="Le commercial, les RH, l’administrateur et la facturation pourront le lire. Après l’envoi, vous ne pourrez plus le modifier."
        confirmLabel="Envoyer le rapport"
        onConfirm={send}
        onCancel={() => setConfirm(false)}
      />
    </Card>
  )
}
