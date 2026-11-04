import { useCallback, useEffect, useState } from 'react'
import { Check, X } from 'lucide-react'
import { listAbsencesForHr, listEmployees, refuseAbsence, validateAbsence, type Absence } from '../../data/absences'
import { ApiError } from '../../data/http'
import { ABSENCE_TYPE_LABELS } from '../../domain/absences'
import { formatDate } from '../../domain/format'
import { FIELD_SUBTYPE_LABELS, ROLE_LABELS, type FieldSubtype, type Role } from '../../domain/roles'
import { Button, Card, EmptyState, Input, Select, useToast } from '../../ui'
import { AbsenceForm } from './AbsenceForm'
import { StatusChip } from './MyAbsencesPage'

type Employee = { id: string; name: string; role: string; fieldSubtype: string | null }
const roleText = (e: Employee) => (e.fieldSubtype ? FIELD_SUBTYPE_LABELS[e.fieldSubtype as FieldSubtype] : ROLE_LABELS[e.role as Role])

// US3 : vue RH — demandes en attente (valider ou refuser avec motif, l'employé est notifié), historique, et encodage d'une
// absence pour le compte d'un employé (validée tout de suite). Aucune donnée commerciale ni financière.
export function AbsencesHrPage() {
  const toast = useToast()
  const [tab, setTab] = useState<'attente' | 'toutes' | 'encoder'>('attente')
  const [items, setItems] = useState<Absence[] | null>(null)
  const [employees, setEmployees] = useState<Employee[]>([])
  const [employeeId, setEmployeeId] = useState('')
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(() => listAbsencesForHr(tab === 'toutes').then(setItems).catch(() => setItems([])), [tab])
  useEffect(() => {
    setItems(null)
    void load()
  }, [load])
  useEffect(() => {
    listEmployees().then(setEmployees).catch(() => undefined)
  }, [])

  const decide = async (a: Absence, kind: 'validate' | 'refuse') => {
    setBusy(a.id)
    try {
      const r = kind === 'validate' ? await validateAbsence(a.id) : await refuseAbsence(a.id, reasons[a.id] ?? '')
      toast.success(kind === 'validate' ? `L’absence de ${a.name} est validée.` : `L’absence de ${a.name} est refusée.`)
      r.warnings.forEach((w) => toast.error(w))
      await load()
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'L’action a échoué. Réessayez.')
    } finally {
      setBusy(null)
    }
  }

  const selected = employees.find((e) => e.id === employeeId)

  return (
    <div className="space-y-6">
      <h1 className="text-4xl">Absences à valider</h1>
      <div role="tablist" aria-label="Absences" className="flex flex-wrap gap-2">
        {([['attente', 'En attente'], ['toutes', 'Historique'], ['encoder', 'Encoder pour un employé']] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`min-h-12 flex-1 rounded-ui border px-4 text-lg font-medium sm:flex-none ${tab === id ? 'border-accent bg-accent text-accent-contrast' : 'border-line bg-surface hover:bg-accent-soft'}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'encoder' ? (
        <Card title="Encoder une absence pour le compte d’un employé">
          <p className="mb-4 text-sm text-muted">Utile pour les équipes peu à l’aise avec l’outil. L’absence est validée tout de suite et l’employé en est prévenu.</p>
          <div className="mb-4 max-w-md">
            <Select label="Employé" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
              <option value="">Choisir un employé…</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.name} — {roleText(e)}</option>)}
            </Select>
          </div>
          {selected ? <AbsenceForm key={selected.id} isFlexiJob={selected.fieldSubtype === 'flexi_job'} userId={selected.id} onCreated={() => undefined} submitLabel={`Enregistrer l’absence de ${selected.name}`} /> : <p className="text-muted">Choisissez d’abord un employé.</p>}
        </Card>
      ) : items === null ? (
        <p className="text-muted">Chargement…</p>
      ) : items.length === 0 ? (
        <EmptyState title="Aucune demande" text={tab === 'attente' ? 'Toutes les demandes ont été traitées.' : 'Aucune absence enregistrée.'} />
      ) : (
        <ul className="space-y-3">
          {items.map((a) => (
            <li key={a.id}>
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xl font-medium">{a.name} <span className="text-base font-normal text-muted">{roleText(a)}</span></p>
                    <p>{a.startDate === a.endDate ? formatDate(a.startDate) : `Du ${formatDate(a.startDate)} au ${formatDate(a.endDate)}`} · {ABSENCE_TYPE_LABELS[a.type]}{a.onBehalf ? ' · encodée par les RH' : ''}</p>
                    {a.comment && <p className="text-muted">{a.comment}</p>}
                    {a.decisionReason && <p className="text-sm text-muted">Motif : {a.decisionReason}</p>}
                  </div>
                  <StatusChip status={a.status} />
                </div>
                {a.status === 'demandee' && (
                  <div className="mt-4 grid gap-3 md:grid-cols-[1fr_auto_auto] md:items-end">
                    <Input label="Motif (obligatoire pour refuser)" value={reasons[a.id] ?? ''} onChange={(e) => setReasons((m) => ({ ...m, [a.id]: e.target.value }))} />
                    <Button variant="primary" icon={<Check className="h-5 w-5" aria-hidden />} loading={busy === a.id} onClick={() => decide(a, 'validate')}>Valider</Button>
                    <Button icon={<X className="h-5 w-5" aria-hidden />} disabled={busy === a.id || !(reasons[a.id] ?? '').trim()} onClick={() => decide(a, 'refuse')}>Refuser</Button>
                  </div>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
