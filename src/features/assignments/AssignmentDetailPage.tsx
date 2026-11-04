import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, CircleAlert, Truck, UserMinus, UserPlus } from 'lucide-react'
import { assign, getAssignDetail, removeAssignment, type AssignDetail, type Candidate } from '../../data/assignments'
import { ApiError } from '../../data/http'
import { ASSIGN_ROLE_LABELS, type AssignRole } from '../../domain/assignments'
import { formatDayMonth, formatTime, formatWeekdayShort } from '../../domain/format'
import { FIELD_SUBTYPE_LABELS, type FieldSubtype } from '../../domain/roles'
import { Badge, Button, Card, ConfirmModal, EmptyState, Input, Select, useToast } from '../../ui'
import { useAuth } from '../auth/AuthContext'
import { CoverageChips } from './CoverageChips'

const ABSENCE_LABEL: Record<string, string> = { conge: 'Congé', indisponibilite: 'Indisponibilité', autre: 'Absence' }

// US7 : affecter le personnel (filtré par poste, flexi-jobs inclus) et les véhicules à un événement Commandé.
// Les conflits sont affichés, jamais cachés ; ils bloquent, sauf forçage par admin_ceo avec un motif tracé.
export function AssignmentDetailPage() {
  const { id = '' } = useParams()
  const toast = useToast()
  const { profile } = useAuth()
  const [data, setData] = useState<AssignDetail | null | undefined>(undefined)
  const [filter, setFilter] = useState<AssignRole | 'tous'>('tous')
  const [roleChoice, setRoleChoice] = useState<Record<string, AssignRole>>({})
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const [toRemove, setToRemove] = useState<{ id: string; label: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(() => getAssignDetail(id).then(setData).catch(() => setData(null)), [id])
  useEffect(() => {
    void load()
  }, [load])

  if (data === undefined) return <p className="text-muted">Chargement…</p>
  if (data === null) return <p>Cet événement est introuvable ou n’est pas encore commandé. <Link className="text-accent underline" to="/affectations">Retour aux affectations</Link></p>
  const isAdmin = profile?.role === 'admin_ceo'
  const e = data.event

  const run = async (key: string, body: { userId?: string; vehicleId?: string; roleOnEvent?: AssignRole; forceReason?: string }, done: string) => {
    setBusy(key)
    try {
      const r = await assign(id, body)
      if (r.ok) {
        toast.success(done)
        setReasons((m) => ({ ...m, [key]: '' }))
        await load()
      } else {
        toast.error(r.message)
        await load()
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'L’affectation a échoué. Réessayez.')
    } finally {
      setBusy(null)
    }
  }

  const roleFor = (c: Candidate): AssignRole => roleChoice[c.id] ?? (c.roles.length === 1 ? c.roles[0] : (data.coverage.find((l) => !l.complete && c.roles.includes(l.kind as AssignRole))?.kind as AssignRole | undefined) ?? c.roles[0])
  const shown = data.candidates.filter((c) => !c.alreadyAssigned && (filter === 'tous' || c.roles.includes(filter)))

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

  return (
    <div className="space-y-6">
      <Link to="/affectations" className="inline-flex min-h-11 items-center gap-2 text-accent"><ArrowLeft className="h-5 w-5" aria-hidden /> Retour aux affectations</Link>
      <div>
        <p className="text-muted">{formatWeekdayShort(e.eventDate)} · {formatTime(e.startTime)}–{formatTime(e.endTime)} · {e.guestCount} personnes</p>
        <h1 className="text-4xl">{e.title}</h1>
        <p className="text-muted">{e.reference} · {e.location}</p>
        <Link to={`/fiche/${e.id}`} className="inline-flex min-h-11 items-center text-accent underline">Voir la fiche de l’événement</Link>
      </div>

      <Card title="Couverture du besoin"><CoverageChips lines={data.coverage} /></Card>

      {data.absences.length > 0 && (
        <Card title={`Absences validées le ${formatDayMonth(e.eventDate)}`}>
          <ul className="space-y-1">
            {data.absences.map((a, i) => (
              <li key={i}><span className="font-medium">{a.name}</span> · {ABSENCE_LABEL[a.type] ?? 'Absence'} du {formatDayMonth(a.startDate)} au {formatDayMonth(a.endDate)}</li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="Déjà affectés">
        {data.assigned.length === 0 ? (
          <p className="text-muted">Personne n’est encore affecté à cet événement.</p>
        ) : (
          <ul className="divide-y divide-line">
            {data.assigned.map((a) => {
              const label = a.name ? `${a.name} — ${ASSIGN_ROLE_LABELS[a.role!]}` : `${a.vehicleName} (${a.plate})`
              return (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="flex items-center gap-2 font-medium">{a.vehicleId && <Truck className="h-5 w-5 text-muted" aria-hidden />} {label}</p>
                    {a.forcedReason && <p className="text-sm text-warn">Conflit forcé par le CEO : {a.forcedReason}</p>}
                  </div>
                  <Button variant="ghost" icon={<UserMinus className="h-5 w-5" aria-hidden />} onClick={() => setToRemove({ id: a.id, label })}>Retirer</Button>
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <Card title="Personnel disponible">
        <div className="mb-4 max-w-xs">
          <Select label="Poste" value={filter} onChange={(ev) => setFilter(ev.target.value as AssignRole | 'tous')}>
            <option value="tous">Tous les postes</option>
            {(['serveur', 'cuisinier', 'chauffeur', 'maitre_hotel'] as const).map((r) => <option key={r} value={r}>{ASSIGN_ROLE_LABELS[r]}s</option>)}
          </Select>
        </div>
        {shown.length === 0 ? (
          <EmptyState title="Personne à afficher" text="Tout le personnel de ce poste est déjà affecté." />
        ) : (
          <ul className="divide-y divide-line">
            {shown.map((c) => {
              const blocked = c.conflicts.length > 0
              const key = `u-${c.id}`
              const role = roleFor(c)
              return (
                <li key={c.id} className="grid gap-3 py-3 md:grid-cols-[1fr_auto] md:items-center">
                  <div>
                    <p className="font-medium">
                      {c.name}{' '}
                      <span className="text-sm font-normal text-muted">
                        {c.role === 'maitre_hotel' ? 'Maître d’hôtel' : FIELD_SUBTYPE_LABELS[c.fieldSubtype as FieldSubtype]}
                      </span>
                    </p>
                    {blocked ? (
                      <ul className="mt-1 space-y-0.5 text-sm text-danger">
                        {c.conflicts.map((k) => <li key={k.message} className="flex items-start gap-1.5"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {k.message}</li>)}
                      </ul>
                    ) : (
                      <p className="text-sm text-ok">Aucun conflit</p>
                    )}
                  </div>
                  <div className="flex flex-col gap-2 md:items-end">
                    {c.roles.length > 1 && (
                      <label className="text-sm">
                        <span className="sr-only">Poste de {c.name}</span>
                        <select className="min-h-11 rounded-ui border border-line bg-surface px-2" value={role} onChange={(ev) => setRoleChoice((m) => ({ ...m, [c.id]: ev.target.value as AssignRole }))}>
                          {c.roles.map((r) => <option key={r} value={r}>{ASSIGN_ROLE_LABELS[r]}</option>)}
                        </select>
                      </label>
                    )}
                    {!blocked && (
                      <Button icon={<UserPlus className="h-5 w-5" aria-hidden />} loading={busy === key} onClick={() => run(key, { userId: c.id, roleOnEvent: role }, `${c.name} est affecté(e).`)}>
                        Affecter
                      </Button>
                    )}
                    {blocked && !isAdmin && <Badge tone="danger">Affectation impossible : conflit</Badge>}
                    {blocked && isAdmin && (
                      <div className="flex flex-col gap-2 md:w-72">
                        <Input label="Motif du forçage" value={reasons[key] ?? ''} onChange={(ev) => setReasons((m) => ({ ...m, [key]: ev.target.value }))} />
                        <Button variant="secondary" loading={busy === key} disabled={!(reasons[key] ?? '').trim()} onClick={() => run(key, { userId: c.id, roleOnEvent: role, forceReason: reasons[key] }, `${c.name} est affecté(e) malgré le conflit (tracé).`)}>
                          Forcer l’affectation
                        </Button>
                      </div>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <Card title="Véhicules">
        <ul className="divide-y divide-line">
          {data.vehicles.filter((v) => !v.alreadyAssigned).map((v) => {
            const blocked = v.conflicts.length > 0
            const key = `v-${v.id}`
            return (
              <li key={v.id} className="grid gap-3 py-3 md:grid-cols-[1fr_auto] md:items-center">
                <div>
                  <p className="font-medium">{v.name} <span className="text-sm font-normal text-muted">{v.plate}</span></p>
                  {blocked ? <p className="text-sm text-danger">{v.conflicts.map((k) => k.message).join(' ; ')}</p> : <p className="text-sm text-ok">Aucun conflit</p>}
                </div>
                <div className="flex flex-col gap-2 md:w-72">
                  {!blocked && <Button icon={<Truck className="h-5 w-5" aria-hidden />} loading={busy === key} onClick={() => run(key, { vehicleId: v.id }, `${v.name} est affecté.`)}>Affecter</Button>}
                  {blocked && !isAdmin && <Badge tone="danger">Affectation impossible : conflit</Badge>}
                  {blocked && isAdmin && (
                    <>
                      <Input label="Motif du forçage" value={reasons[key] ?? ''} onChange={(ev) => setReasons((m) => ({ ...m, [key]: ev.target.value }))} />
                      <Button variant="secondary" loading={busy === key} disabled={!(reasons[key] ?? '').trim()} onClick={() => run(key, { vehicleId: v.id, forceReason: reasons[key] }, `${v.name} est affecté malgré le conflit (tracé).`)}>Forcer l’affectation</Button>
                    </>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      </Card>

      <ConfirmModal
        open={toRemove !== null}
        title="Retirer cette affectation ?"
        message={toRemove ? `« ${toRemove.label} » ne sera plus affecté(e) à cet événement. La personne sera prévenue.` : ''}
        confirmLabel="Retirer l’affectation"
        danger
        onConfirm={remove}
        onCancel={() => setToRemove(null)}
      />
    </div>
  )
}
