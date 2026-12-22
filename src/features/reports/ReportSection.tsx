import { useCallback, useEffect, useRef, useState } from 'react'
import { ImagePlus, Send, Trash2, TriangleAlert } from 'lucide-react'
import { ApiError } from '../../data/http'
import { addIncident, addPhoto, getReport, photoUrl, removePhoto, saveReportDraft, sendReport, type Incident, type Photo, type ReportFile } from '../../data/reports'
import { formatDateTime } from '../../domain/format'
import { INCIDENT_KINDS, INCIDENT_KIND_LABELS, MAX_PHOTOS, PHOTO_TYPES, REPORT_FIELDS, reportAccess, type IncidentKind, type ReportFields } from '../../domain/reports'
import type { EventStatus } from '../../domain/statuses'
import { Alert, Badge, Button, Card, ConfirmModal, Modal, Select, Textarea, useToast } from '../../ui'
import { useAuth } from '../auth/AuthContext'

const empty: ReportFields = { course: '', clientRemarks: '', gaps: '' }

export function ReportView({ r }: { r: ReportFields & { author: string; sentAt: string | null } }) {
  return (
    <dl className="space-y-4">
      {REPORT_FIELDS.filter((f) => r[f.key]).map((f) => <div key={f.key}><dt className="font-semibold">{f.label}</dt><dd className="whitespace-pre-line">{r[f.key]}</dd></div>)}
      <p className="text-sm">Rédigé par {r.author}{r.sentAt ? `, envoyé le ${formatDateTime(r.sentAt)}` : ''}</p>
    </dl>
  )
}

export function Incidents({ items }: { items: readonly Incident[] }) {
  return (
    <ul className="space-y-3">
      {items.map((i) => (
        <li key={i.id}>
          <Alert tone="warn" title={INCIDENT_KIND_LABELS[i.kind]}><p>{i.text}</p><p className="text-sm">{i.author}, {formatDateTime(i.createdAt)}</p></Alert>
        </li>
      ))}
    </ul>
  )
}

export function Photos({ items, onRemove }: { items: readonly Photo[]; onRemove?: (p: Photo) => void }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {items.map((p, n) => (
        <li key={p.id} className="relative">
          <a href={photoUrl(p.id)} target="_blank" rel="noreferrer"><img src={photoUrl(p.id)} alt={`Photo ${n + 1} du rapport`} loading="lazy" className="aspect-[4/3] w-full rounded-ui border border-line object-cover" /></a>
          {onRemove && p.mine && <button type="button" aria-label={`Retirer la photo ${n + 1}`} onClick={() => onRemove(p)} className="absolute right-2 top-2 inline-flex h-11 w-11 items-center justify-center rounded-full border-2 border-control bg-surface hover:bg-accent-soft"><Trash2 className="h-5 w-5" aria-hidden /></button>}
        </li>
      ))}
    </ul>
  )
}

// US2 et 6.5 : rapport, incidents et photos d'un événement. Le maître d'hôtel affecté rédige ; le CEO et le responsable
// événementiel lisent tout et ajoutent des incidents ; les RH ne voient que les incidents qui les concernent.
export function ReportSection({ eventId, status, assignedMaitreHotel = false }: { eventId: string; status: EventStatus; assignedMaitreHotel?: boolean }) {
  const toast = useToast()
  const { profile } = useAuth()
  const access = profile ? reportAccess(profile.role) : 'rien'
  // Le serveur refuse (403) les rôles sans accès : on ne les interroge pas.
  const allowed = access === 'tout' || access === 'incidents' || assignedMaitreHotel
  const [file, setFile] = useState<Partial<ReportFile> | null | undefined>(undefined)
  const [form, setForm] = useState<ReportFields>(empty)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [incident, setIncident] = useState<{ kind: IncidentKind; text: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const picker = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    if (!allowed) return setFile(null)
    const f = await getReport(eventId).catch(() => null)
    setFile(f)
    if (f?.report) setForm({ course: f.report.course, clientRemarks: f.report.clientRemarks, gaps: f.report.gaps })
  }, [eventId, allowed])
  useEffect(() => {
    void load()
  }, [load, status])

  if (file === undefined) return <p>Chargement…</p>
  if (!allowed || (status !== 'en_cours' && status !== 'cloture')) return null
  const incidents = file?.incidents ?? []
  if (access === 'incidents' || !file) return <Card title="Incidents">{incidents.length > 0 ? <Incidents items={incidents} /> : <p>Aucun incident ne concerne les RH ou la logistique.</p>}</Card>
  const rep = file.report
  const photos = file.photos ?? []

  const run = async (key: string, action: () => Promise<ReportFile | void>, done: string) => {
    setBusy(key)
    setError(null)
    try {
      const f = await action()
      if (f) setFile(f)
      else await load()
      toast.success(done)
      return true
    } catch (e) {
      const m = e instanceof ApiError ? e.message : 'L’enregistrement a échoué. Réessayez.'
      if (key === 'incident') setError(m)
      else toast.error(m)
      return false
    } finally {
      setBusy(null)
    }
  }
  const upload = async (list: FileList | null) => {
    for (const f of Array.from(list ?? []).slice(0, MAX_PHOTOS)) if (!(await run('photo', () => addPhoto(eventId, f), 'La photo est ajoutée.'))) break
    if (picker.current) picker.current.value = ''
  }

  return (
    <div className="space-y-5">
      <Card title="Incidents" tone={incidents.length > 0 ? 'warn' : undefined} actions={file.canAddIncident ? <Button icon={<TriangleAlert className="h-5 w-5" aria-hidden />} onClick={() => { setError(null); setIncident({ kind: 'livraison', text: '' }) }}>Signaler un incident</Button> : undefined}>
        {incidents.length > 0 ? <Incidents items={incidents} /> : <p>Aucun incident signalé.</p>}
      </Card>

      <Card title="Rapport" actions={rep ? <Badge tone={rep.status === 'envoye' ? 'ok' : 'info'}>{rep.status === 'envoye' ? 'Envoyé' : 'Brouillon'}</Badge> : undefined}>
        {file.canWrite ? (
          <div className="space-y-5">
            {REPORT_FIELDS.map((f) => <Textarea key={f.key} label={f.label} hint={f.hint} rows={2} value={form[f.key]} maxLength={4000} onChange={(e) => setForm((s) => ({ ...s, [f.key]: e.target.value }))} />)}
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button loading={busy === 'save'} onClick={() => void run('save', () => saveReportDraft(eventId, form), 'Le brouillon du rapport est enregistré.')}>Enregistrer le brouillon</Button>
              <Button variant="primary" icon={<Send className="h-5 w-5" aria-hidden />} loading={busy === 'send'} onClick={() => setConfirm(true)}>Envoyer le rapport</Button>
            </div>
          </div>
        ) : rep ? <ReportView r={rep} /> : <p>Le rapport du maître d’hôtel n’est pas encore arrivé.</p>}
      </Card>

      {(photos.length > 0 || file.canAddPhoto) && (
        <Card title={`Photos (${photos.length})`} actions={file.canAddPhoto && photos.length < MAX_PHOTOS ? (
          <>
            <input ref={picker} type="file" multiple accept={Object.keys(PHOTO_TYPES).join(',')} aria-label="Ajouter des photos" className="sr-only" tabIndex={-1} onChange={(e) => void upload(e.target.files)} />
            <Button icon={<ImagePlus className="h-5 w-5" aria-hidden />} loading={busy === 'photo'} onClick={() => picker.current?.click()}>Ajouter des photos</Button>
          </>
        ) : undefined}>
          {photos.length > 0 ? <Photos items={photos} onRemove={file.canAddPhoto ? (p) => void run('photo', () => removePhoto(p.id).then(() => undefined), 'La photo est retirée.') : undefined} /> : <p>{MAX_PHOTOS} photos au maximum, 5 Mo chacune (JPEG, PNG ou WebP).</p>}
        </Card>
      )}

      <Modal open={incident !== null} title="Signaler un incident" onClose={() => setIncident(null)}>
        {incident && (
          <div className="space-y-4">
            <Select label="Nature" value={incident.kind} onChange={(e) => setIncident({ ...incident, kind: e.target.value as IncidentKind })}>
              {INCIDENT_KINDS.map((k) => <option key={k} value={k}>{INCIDENT_KIND_LABELS[k]}</option>)}
            </Select>
            <Textarea label="Que s’est-il passé ?" required rows={4} maxLength={1000} value={incident.text} onChange={(e) => setIncident({ ...incident, text: e.target.value })} hint="Livraison, matériel ou personnel : les RH et la logistique sont aussi prévenues." />
            {error && <Alert live tone="danger">{error}</Alert>}
            <Button variant="primary" className="w-full" loading={busy === 'incident'} onClick={() => void run('incident', () => addIncident(eventId, incident.kind, incident.text), 'L’incident est signalé.').then((ok) => ok && setIncident(null))}>Enregistrer l’incident</Button>
          </div>
        )}
      </Modal>
      <ConfirmModal
        open={confirm}
        title="Envoyer le rapport ?"
        message="Le CEO et le responsable événementiel pourront le lire. Après l’envoi, vous ne pourrez plus le modifier."
        confirmLabel="Envoyer le rapport"
        onConfirm={() => { setConfirm(false); void run('send', () => saveReportDraft(eventId, form).then(() => sendReport(eventId)), 'Le rapport est envoyé.') }}
        onCancel={() => setConfirm(false)}
      />
    </div>
  )
}
