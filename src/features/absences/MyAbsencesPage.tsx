import { useCallback, useEffect, useState } from 'react'
import { cancelAbsence, listMyAbsences, type Absence } from '../../data/absences'
import { ABSENCE_STATUS_LABELS, ABSENCE_TYPE_LABELS, canCancel } from '../../domain/absences'
import { formatDate } from '../../domain/format'
import { Badge, Button, Card, ConfirmModal, EmptyState, useToast } from '../../ui'
import { useAuth } from '../auth/AuthContext'
import { AbsenceForm } from './AbsenceForm'

export const StatusChip = ({ status }: { status: Absence['status'] }) => (
  <Badge tone={status === 'validee' ? 'ok' : status === 'refusee' ? 'danger' : status === 'demandee' ? 'warn' : 'info'}>{ABSENCE_STATUS_LABELS[status]}</Badge>
)

// US3 : « Mes absences » — pour chaque employé (y compris terrain) : nouvelle demande, liste avec statut, annulation
// tant que la demande n'est pas validée. Un flexi-job y déclare ses disponibilités (même mécanisme).
export function MyAbsencesPage() {
  const toast = useToast()
  const { profile } = useAuth()
  const isFlexi = profile?.fieldSubtype === 'flexi_job'
  const [items, setItems] = useState<Absence[] | null>(null)
  const [toCancel, setToCancel] = useState<Absence | null>(null)

  const load = useCallback(() => listMyAbsences().then(setItems).catch(() => setItems([])), [])
  useEffect(() => {
    void load()
  }, [load])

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
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl">{isFlexi ? 'Mes disponibilités et absences' : 'Mes absences'}</h1>
        <p className="mt-2 text-muted">{isFlexi ? 'Déclarez les jours où vous pouvez travailler. Les RH valident ; seule une demande validée est prise en compte.' : 'Faites une demande : les RH la valident. Seule une absence validée est prise en compte dans les plannings.'}</p>
      </div>

      <Card title="Nouvelle demande">
        <AbsenceForm isFlexiJob={isFlexi} onCreated={load} submitLabel="Envoyer la demande" />
      </Card>

      <section>
        <h2 className="mb-3 text-2xl">Mes demandes</h2>
        {items === null ? (
          <p className="text-muted">Chargement…</p>
        ) : items.length === 0 ? (
          <EmptyState title="Aucune demande" text="Vos demandes d’absence apparaîtront ici avec leur statut." />
        ) : (
          <ul className="space-y-3">
            {items.map((a) => (
              <li key={a.id}>
                <Card>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xl font-medium">{a.startDate === a.endDate ? formatDate(a.startDate) : `Du ${formatDate(a.startDate)} au ${formatDate(a.endDate)}`}</p>
                      <p className="text-muted">{ABSENCE_TYPE_LABELS[a.type]}{a.onBehalf ? ' · encodée par les RH' : ''}</p>
                      {a.comment && <p className="mt-1">{a.comment}</p>}
                      {a.decisionReason && <p className="mt-1 text-sm text-muted">Motif : {a.decisionReason}</p>}
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      <StatusChip status={a.status} />
                      {canCancel(a.status) && <Button variant="ghost" onClick={() => setToCancel(a)}>Annuler la demande</Button>}
                    </div>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ConfirmModal
        open={toCancel !== null}
        title="Annuler cette demande ?"
        message="La demande sera retirée de la liste des RH."
        confirmLabel="Annuler la demande"
        danger
        onConfirm={cancel}
        onCancel={() => setToCancel(null)}
      />
    </div>
  )
}
