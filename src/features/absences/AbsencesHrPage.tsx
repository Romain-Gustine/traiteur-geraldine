import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarOff, Check, X } from 'lucide-react'
import { listAbsencesForHr, listEmployees, refuseAbsence, validateAbsence, type Absence } from '../../data/absences'
import { ApiError } from '../../data/http'
import { ABSENCE_STATUSES, ABSENCE_STATUS_LABELS, ABSENCE_TYPE_LABELS } from '../../domain/absences'
import { formatDate } from '../../domain/format'
import { FIELD_SUBTYPE_LABELS, ROLE_LABELS, type FieldSubtype, type Role } from '../../domain/roles'
import { Button, Card, EmptyState, Modal, PageHeader, Search, Select, Table, Tabs, Textarea, buttonClass, matches, usePaged, useToast } from '../../ui'
import { useAuth } from '../auth/AuthContext'
import { AbsenceForm } from './AbsenceForm'
import { StatusChip } from './MyAbsencesPage'

type Employee = { id: string; name: string; role: string; fieldSubtype: string | null }
const roleText = (e: Employee | Absence) => (e.fieldSubtype ? FIELD_SUBTYPE_LABELS[e.fieldSubtype as FieldSubtype] : ROLE_LABELS[e.role as Role])
export const period = (a: Pick<Absence, 'startDate' | 'endDate'>) => (a.startDate === a.endDate ? formatDate(a.startDate) : `${formatDate(a.startDate)} – ${formatDate(a.endDate)}`)

// US3 : vue RH. Demandes en attente (accepter, ou refuser avec un motif), historique, et absence saisie pour un employé.
export function AbsencesHrPage() {
  const toast = useToast()
  const { profile } = useAuth()
  const [tab, setTab] = useState<'attente' | 'toutes' | 'encoder'>('attente')
  const [items, setItems] = useState<Absence[] | null>(null)
  const [employees, setEmployees] = useState<Employee[]>([])
  const [employeeId, setEmployeeId] = useState('')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('toutes')
  const [toRefuse, setToRefuse] = useState<Absence | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(() => listAbsencesForHr(true).then(setItems).catch(() => setItems([])), [])
  useEffect(() => {
    void load()
    listEmployees().then(setEmployees).catch(() => undefined)
  }, [load])

  const decide = async (a: Absence, kind: 'validate' | 'refuse') => {
    setBusy(a.id)
    try {
      const r = kind === 'validate' ? await validateAbsence(a.id) : await refuseAbsence(a.id, reason.trim())
      toast.success(kind === 'validate' ? `L’absence de ${a.name} est validée.` : `L’absence de ${a.name} est refusée.`)
      r.warnings.forEach((w) => toast.error(w))
      setToRefuse(null)
      await load()
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'L’action a échoué. Réessayez.')
    } finally {
      setBusy(null)
    }
  }

  const waiting = (items ?? []).filter((a) => a.status === 'demandee')
  const list = tab === 'attente' ? waiting : (items ?? []).filter((a) => matches(query, a.name) && (status === 'toutes' || a.status === status))
  const { shown, more } = usePaged(list, 15, `${tab}${query}${status}`)
  const selected = employees.find((e) => e.id === employeeId)

  return (
    <div className="space-y-5">
      <PageHeader title="Absences à valider">
        {profile?.role === 'admin_ceo' && <Link to="/mes-absences" className={buttonClass('secondary')}><CalendarOff className="h-5 w-5" aria-hidden /> Mes absences</Link>}
      </PageHeader>
      <Tabs label="Absences" value={tab} onChange={setTab} tabs={[{ id: 'attente', label: 'En attente', count: waiting.length }, { id: 'toutes', label: 'Historique' }, { id: 'encoder', label: 'Saisir pour un employé' }]} />

      {tab === 'encoder' ? (
        <Card title="Absence saisie pour un employé">
          <p className="mb-4">Elle est validée tout de suite et l’employé est prévenu.</p>
          <div className="mb-4 max-w-md">
            <Select label="Employé" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
              <option value="">Choisir un employé…</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.name} ({roleText(e)})</option>)}
            </Select>
          </div>
          {selected && <AbsenceForm key={selected.id} isFlexiJob={selected.fieldSubtype === 'flexi_job'} userId={selected.id} onCreated={() => void load()} submitLabel={`Enregistrer l’absence de ${selected.name}`} />}
        </Card>
      ) : items === null ? <p>Chargement…</p> : tab === 'attente' ? (
        waiting.length === 0 ? <EmptyState title="Aucune demande en attente" text="Toutes les demandes ont été traitées." /> : (
          <ul className="space-y-3">
            {shown.map((a) => (
              <li key={a.id}>
                <Card className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
                  <div className="min-w-0 flex-1">
                    <h2>{a.name} <span className="text-base font-normal">· {roleText(a)}</span></h2>
                    <p className="mt-1 text-lg font-semibold">{period(a)} · {ABSENCE_TYPE_LABELS[a.type]}</p>
                    {a.comment && <p>« {a.comment} »</p>}
                  </div>
                  <div className="flex gap-3 max-sm:w-full max-sm:[&>*]:flex-1">
                    <Button aria-label={`Refuser l’absence de ${a.name}`} icon={<X className="h-5 w-5" aria-hidden />} disabled={busy === a.id} onClick={() => { setReason(''); setToRefuse(a) }}>Refuser…</Button>
                    <Button aria-label={`Valider l’absence de ${a.name}`} icon={<Check className="h-5 w-5" aria-hidden />} loading={busy === a.id} onClick={() => void decide(a, 'validate')}>Valider</Button>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <Search label="Chercher un nom" value={query} onChange={setQuery} />
            <select aria-label="Statut" className="min-h-12 rounded-ui border-2 border-control bg-surface px-3 md:min-h-11" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="toutes">Tous les statuts</option>
              {ABSENCE_STATUSES.map((s) => <option key={s} value={s}>{ABSENCE_STATUS_LABELS[s]}</option>)}
            </select>
          </div>
          {list.length === 0 ? <EmptyState title="Aucune absence" /> : (
            <Table caption="Historique des absences" rows={shown} rowKey={(a) => a.id} columns={[
              { header: 'Employé', cell: (a) => <span className="font-semibold">{a.name}</span> },
              { header: 'Période', cell: (a) => period(a) },
              { header: 'Type', cell: (a) => ABSENCE_TYPE_LABELS[a.type], secondary: true },
              { header: 'Motif', cell: (a) => a.decisionReason ?? '—', secondary: true },
              { header: 'Statut', cell: (a) => <StatusChip status={a.status} /> },
            ]} />
          )}
        </>
      )}
      {tab !== 'encoder' && more}

      <Modal open={toRefuse !== null} title="Refuser cette absence ?" onClose={() => setToRefuse(null)}>
        {toRefuse && (
          <div className="space-y-4">
            <p className="font-semibold">{toRefuse.name}, {period(toRefuse)}</p>
            <Textarea label="Motif du refus" required hint="Transmis à l’employé." value={reason} onChange={(e) => setReason(e.target.value)} />
            <Button variant="danger" className="w-full" disabled={!reason.trim()} loading={busy === toRefuse.id} onClick={() => void decide(toRefuse, 'refuse')}>Refuser l’absence</Button>
          </div>
        )}
      </Modal>
    </div>
  )
}
