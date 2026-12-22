import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Truck, UserPlus, X } from 'lucide-react'
import { assign, getAssignDetail, removeAssignment, type AssignDetail } from '../../data/assignments'
import { ApiError } from '../../data/http'
import { ASSIGN_ROLE_LABELS, isFirmConflict, missingText, type AssignRole, type Conflict } from '../../domain/assignments'
import { formatTime, formatWeekdayShort } from '../../domain/format'
import { eventPath, FIELD_SUBTYPE_LABELS, type FieldSubtype } from '../../domain/roles'
import { Alert, Button, Card, ConfirmModal, Disclosure, EmptyState, Input, Modal, PageHeader, Search, Tabs, buttonClass, matches, usePaged, useToast } from '../../ui'
import { useAuth } from '../auth/AuthContext'
import { missingTone } from './AssignmentsPage'

type Post = AssignRole | 'vehicule'
type Row = { key: string; id: string; name: string; detail: string; conflicts: Conflict[]; body: { userId?: string; vehicleId?: string; roleOnEvent?: AssignRole } }

// US7 : affecter une équipe. En tête, ce qui manque ; un onglet par poste, ouvert sur le premier qui manque ; les disponibles
// d'abord, les indisponibles repliés avec leur raison. Un congé validé bloque pour tout le monde (6.2) ; le CEO seul peut forcer un
// autre conflit, avec un motif tracé.
export function AssignmentDetailPage() {
  const { id = '' } = useParams()
  const toast = useToast()
  const { profile } = useAuth()
  const [data, setData] = useState<AssignDetail | null | undefined>(undefined)
  const [chosen, setChosen] = useState<Post | null>(null)
  const [query, setQuery] = useState('')
  const [toRemove, setToRemove] = useState<{ id: string; label: string } | null>(null)
  const [toForce, setToForce] = useState<Row | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(() => getAssignDetail(id).then(setData).catch(() => setData(null)), [id])
  useEffect(() => {
    void load()
  }, [load])

  const post: Post = chosen ?? data?.coverage.find((l) => !l.complete)?.kind ?? 'serveur'
  const rows: Row[] = !data ? [] : (post === 'vehicule'
    ? data.vehicles.filter((v) => !v.alreadyAssigned).map((v) => ({ key: `v-${v.id}`, id: v.id, name: v.name, detail: v.plate, conflicts: v.conflicts, body: { vehicleId: v.id } }))
    : data.candidates.filter((c) => !c.alreadyAssigned && c.roles.includes(post)).map((c) => ({ key: `u-${c.id}`, id: c.id, name: c.name, detail: c.fieldSubtype === 'flexi_job' ? FIELD_SUBTYPE_LABELS[c.fieldSubtype as FieldSubtype] : '', conflicts: c.conflicts, body: { userId: c.id, roleOnEvent: post } }))
  ).filter((r) => matches(query, r.name, r.detail))
  const free = rows.filter((r) => r.conflicts.length === 0)
  const taken = rows.filter((r) => r.conflicts.length > 0)
  const { shown, more } = usePaged(free, 8, `${post}${query}`)

  if (data === undefined || !profile) return <p>Chargement…</p>
  if (data === null) return <p>Cet événement est introuvable ou n’est pas encore commandé. <Link className="text-accent-ink underline" to="/affectations">Retour aux affectations</Link></p>
  const e = data.event
  const isCeo = profile.role === 'admin_ceo'
  const missing = missingText(data.coverage)
  const tone = missingTone({ complete: missing === '', eventDate: e.eventDate })

  const run = async (r: Row, forceReason?: string) => {
    setBusy(r.key)
    try {
      const res = await assign(id, { ...r.body, forceReason })
      if (res.ok) {
        toast.success(`${r.name} : affectation enregistrée${forceReason ? ', malgré le conflit' : ''}.`)
        setToForce(null)
        setReason('')
      } else toast.error(res.message)
      await load()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'L’affectation a échoué. Réessayez.')
    } finally {
      setBusy(null)
    }
  }
  const remove = async () => {
    if (!toRemove) return
    try {
      await removeAssignment(toRemove.id)
      toast.success('L’affectation a été retirée.')
      await load()
    } catch {
      toast.error('L’affectation n’a pas pu être retirée.')
    }
    setToRemove(null)
  }
  const count = (k: Post) => {
    const l = data.coverage.find((x) => x.kind === k)
    if (l) return `${l.assigned}/${l.required}`
    return String(data.assigned.filter((a) => a.role === k).length)
  }
  const POSTS: { id: Post; label: string }[] = [{ id: 'serveur', label: 'Serveurs' }, { id: 'chauffeur', label: 'Chauffeurs' }, { id: 'vehicule', label: 'Véhicules' }, { id: 'maitre_hotel', label: 'Maîtres d’hôtel' }]

  return (
    <div className="space-y-5">
      <Link to="/affectations" className="inline-flex min-h-11 items-center gap-2 font-semibold text-accent-ink"><ArrowLeft className="h-5 w-5" aria-hidden /> Affectations</Link>
      <PageHeader title={e.title} text={`${formatWeekdayShort(e.eventDate)}, ${formatTime(e.startTime)} – ${formatTime(e.endTime)} · ${e.guestCount} personnes · ${e.reference}`}>
        <Link to={eventPath(profile.role, e.id)} className={buttonClass('secondary')}>Voir l’événement</Link>
        <Link to={`/planning-semaine?jour=${e.eventDate}`} className={buttonClass('secondary')}>Heures de l’équipe</Link>
      </PageHeader>

      <Alert tone={tone} title={missing ? `Il manque ${missing}` : 'L’équipe est complète'} />

      <Card title={`Déjà affectés (${data.assigned.length})`}>
        {data.assigned.length === 0 ? <p>Personne pour le moment.</p> : (
          <ul className="flex flex-wrap gap-2">
            {data.assigned.map((a) => {
              const label = a.name ?? `${a.vehicleName} (${a.plate})`
              const role = a.role ? ASSIGN_ROLE_LABELS[a.role].toLowerCase() : 'véhicule'
              return (
                <li key={a.id} className="inline-flex items-center gap-1 rounded-ui border border-control bg-stripe pl-3">
                  <span><strong>{label}</strong>, {role}{a.hours && ` de ${formatTime(a.hours.start)} à ${formatTime(a.hours.end)}`}{a.forcedReason && <span className="text-warn"> · conflit forcé : {a.forcedReason}</span>}</span>
                  <button type="button" aria-label={`Retirer ${label}`} onClick={() => setToRemove({ id: a.id, label })} className="inline-flex h-11 w-11 items-center justify-center rounded-ui hover:bg-accent-soft"><X className="h-5 w-5" aria-hidden /></button>
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <Tabs label="Poste" value={post} onChange={(p) => { setChosen(p); setQuery('') }} tabs={POSTS.map((p) => ({ id: p.id, label: `${p.label} ${count(p.id)}`, tone: data.coverage.some((l) => l.kind === p.id && !l.complete) ? tone : undefined }))} />

      <Card title={`Disponibles (${free.length})`} actions={<Search className="w-full sm:w-72" label="Chercher un nom" value={query} onChange={setQuery} />}>
        {free.length === 0 ? <EmptyState title="Personne de disponible" text={taken.length > 0 ? 'Voir ci-dessous qui est pris, et pourquoi.' : undefined} /> : (
          <ul className="grid gap-x-8 lg:grid-cols-2">
            {shown.map((r) => (
              <li key={r.key} className="flex min-h-16 items-center justify-between gap-3 border-b border-line py-2">
                <p><span className="font-semibold">{r.name}</span>{r.detail && <span className="text-sm"> · {r.detail}</span>}</p>
                <Button aria-label={`Affecter ${r.name}`} icon={post === 'vehicule' ? <Truck className="h-5 w-5" aria-hidden /> : <UserPlus className="h-5 w-5" aria-hidden />} loading={busy === r.key} onClick={() => void run(r)}>Affecter</Button>
              </li>
            ))}
          </ul>
        )}
        {more && <div className="mt-4">{more}</div>}
      </Card>

      {taken.length > 0 && (
        <Disclosure key={post} summary={`Indisponibles (${taken.length})`}>
          <ul className="divide-y divide-line">
            {taken.map((r) => (
              <li key={r.key} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0"><p className="font-semibold">{r.name}</p>{r.conflicts.map((c) => <p key={c.message}>{c.message}</p>)}</div>
                {isCeo && !r.conflicts.some(isFirmConflict) && <Button aria-label={`Forcer l’affectation de ${r.name}`} onClick={() => { setReason(''); setToForce(r) }}>Forcer…</Button>}
              </li>
            ))}
          </ul>
        </Disclosure>
      )}

      <Modal open={toForce !== null} title={`Affecter ${toForce?.name ?? ''} malgré le conflit ?`} onClose={() => setToForce(null)}>
        <div className="space-y-4">
          {toForce?.conflicts.map((c) => <Alert key={c.message} tone="danger">{c.message}</Alert>)}
          <Input label="Motif du forçage" required hint="Gardé avec votre nom." value={reason} onChange={(ev) => setReason(ev.target.value)} />
          <Button variant="danger" className="w-full" disabled={!reason.trim()} loading={busy !== null} onClick={() => toForce && void run(toForce, reason.trim())}>Forcer l’affectation</Button>
        </div>
      </Modal>
      <ConfirmModal open={toRemove !== null} title="Retirer cette affectation ?" message={toRemove ? `${toRemove.label} ne participera plus à cet événement. La personne sera prévenue.` : ''} confirmLabel="Retirer l’affectation" danger onConfirm={() => void remove()} onCancel={() => setToRemove(null)} />
    </div>
  )
}
