import { useCallback, useEffect, useState } from 'react'
import { CalendarPlus } from 'lucide-react'
import { cancelAbsence, listMyAbsences, type Absence } from '../../data/absences'
import { ABSENCE_STATUS_LABELS, ABSENCE_TYPE_LABELS, canCancel } from '../../domain/absences'
import { Badge, Button, Card, ConfirmModal, EmptyState, Modal, PageHeader, usePaged, useToast } from '../../ui'
import { useAuth } from '../auth/AuthContext'
import { AbsenceForm } from './AbsenceForm'
import { period } from './AbsencesHrPage'

export const StatusChip = ({ status }: { status: Absence['status'] }) => (
  <Badge tone={status === 'validee' ? 'ok' : status === 'refusee' ? 'danger' : status === 'demandee' ? 'warn' : 'info'}>{ABSENCE_STATUS_LABELS[status]}</Badge>
)

// US3 : mes demandes et leur réponse. La nouvelle demande s'ouvre dans une fenêtre. Un flexi-job déclare ainsi ses disponibilités.
export function MyAbsencesPage() {
  const toast = useToast()
  const { profile } = useAuth()
  const isFlexi = profile?.fieldSubtype === 'flexi_job'
  const [items, setItems] = useState<Absence[] | null>(null)
  const [adding, setAdding] = useState(false)
  const [toCancel, setToCancel] = useState<Absence | null>(null)

  const load = useCallback(() => listMyAbsences().then(setItems).catch(() => setItems([])), [])
  useEffect(() => {
    void load()
  }, [load])
  const { shown, more } = usePaged(items ?? [], 6)

  const cancel = async () => {
    if (!toCancel) return
    try {
      await cancelAbsence(toCancel.id)
      toast.success('La demande est annulée.')
      await load()
    } catch {
      toast.error('La demande n’a pas pu être annulée.')
    }
    setToCancel(null)
  }

  return (
    <div className="space-y-5">
      <PageHeader title={isFlexi ? 'Mes disponibilités' : 'Mes absences'}>
        <Button variant="primary" className="max-sm:w-full" icon={<CalendarPlus className="h-6 w-6" aria-hidden />} onClick={() => setAdding(true)}>Nouvelle demande</Button>
      </PageHeader>
      {items === null ? <p>Chargement…</p> : items.length === 0 ? (
        <EmptyState title="Aucune demande" text={isFlexi ? 'Indiquez les jours où vous pouvez travailler.' : 'Vos demandes et leur réponse apparaîtront ici.'} />
      ) : (
        <ul className="space-y-3">
          {shown.map((a) => (
            <li key={a.id}>
              <Card className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xl font-semibold">{period(a)}</p>
                  <p>{ABSENCE_TYPE_LABELS[a.type]}{a.onBehalf ? ', saisie par les RH' : ''}</p>
                  {a.decisionReason && <p>Motif : {a.decisionReason}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusChip status={a.status} />
                  {canCancel(a.status) && <Button onClick={() => setToCancel(a)}>Annuler</Button>}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {more}
      <Modal open={adding} title={isFlexi ? 'Nouvelle disponibilité' : 'Nouvelle demande'} onClose={() => setAdding(false)}>
        <AbsenceForm isFlexiJob={isFlexi} onCreated={() => { setAdding(false); void load() }} submitLabel="Envoyer la demande" />
      </Modal>
      <ConfirmModal open={toCancel !== null} title="Annuler cette demande ?" message={toCancel ? period(toCancel) : ''} confirmLabel="Annuler la demande" cancelLabel="Garder" danger onConfirm={() => void cancel()} onCancel={() => setToCancel(null)} />
    </div>
  )
}
