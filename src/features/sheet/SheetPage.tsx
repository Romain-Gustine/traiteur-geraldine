import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, CalendarClock, MapPin, Phone, Play, Square, StickyNote, Truck, Users, UtensilsCrossed } from 'lucide-react'
import { ApiError } from '../../data/http'
import { closeEvent, getSheet, startEvent, type Sheet } from '../../data/sheets'
import { ASSIGN_ROLE_LABELS } from '../../domain/assignments'
import { routeUrl } from '../../domain/eventTitle'
import { formatDate, formatQuantity, formatTime, formatWeekdayShort } from '../../domain/format'
import { Button, Card, ConfirmModal, StatusBadge, useToast } from '../../ui'
import { useAuth } from '../auth/AuthContext'
import { ReportSection } from '../reports/ReportSection'

const Block = ({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) => (
  <div className="flex gap-3">
    <span className="mt-1 text-muted" aria-hidden>{icon}</span>
    <div className="min-w-0">
      <p className="text-sm text-muted">{label}</p>
      <div className="text-lg font-medium">{children}</div>
    </div>
  </div>
)

// US1 : fiche événement simplifiée (lecture seule), lisible sur mobile. Aucun prix, aucun montant.
// C'est aussi l'écran du jour J : « Démarrer l'événement » et « Clôturer » (règles dans src/domain/statuses.ts).
export function SheetPage() {
  const { id = '' } = useParams()
  const toast = useToast()
  const { profile } = useAuth()
  const [sheet, setSheet] = useState<Sheet | null | undefined>(undefined)
  const [confirm, setConfirm] = useState<'start' | 'close' | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => getSheet(id).then(setSheet).catch(() => setSheet(null)), [id])
  useEffect(() => {
    void load()
  }, [load])

  if (sheet === undefined) return <p className="text-muted">Chargement…</p>
  if (sheet === null || !profile) return <p>Cette fiche est introuvable ou ne vous est pas accessible. <Link className="text-accent underline" to="/">Retour à l’accueil</Link></p>

  const act = async (kind: 'start' | 'close') => {
    setConfirm(null)
    setBusy(true)
    try {
      await (kind === 'start' ? startEvent(id) : closeEvent(id))
      toast.success(kind === 'start' ? 'L’événement est démarré.' : 'L’événement est clôturé. Il est prêt à être facturé.')
      await load()
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'L’action a échoué. Réessayez.')
    } finally {
      setBusy(false)
    }
  }

  const canSeeFull = profile.role === 'admin_ceo' || profile.role === 'commercial'
  const back = profile.role === 'maitre_hotel' ? '/mes-evenements' : profile.role === 'employe_terrain' ? '/planning' : null

  return (
    <div className="space-y-6">
      {back && <Link to={back} className="inline-flex min-h-11 items-center gap-2 text-accent print:hidden"><ArrowLeft className="h-5 w-5" aria-hidden /> Retour à mon planning</Link>}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-3"><StatusBadge status={sheet.status} /><span className="text-muted">{sheet.reference}</span></div>
        <h1 className="text-4xl">{sheet.title}</h1>
        <p className="text-xl">{formatWeekdayShort(sheet.eventDate)} ({formatDate(sheet.eventDate)})</p>
      </div>

      {(sheet.actions.canStart || sheet.actions.canClose) && (
        <div className="print:hidden">
          {sheet.actions.canStart && <Button variant="primary" className="w-full sm:w-auto" icon={<Play className="h-5 w-5" aria-hidden />} loading={busy} onClick={() => setConfirm('start')}>Démarrer l’événement</Button>}
          {sheet.actions.canClose && <Button variant="primary" className="w-full sm:w-auto" icon={<Square className="h-5 w-5" aria-hidden />} loading={busy} onClick={() => setConfirm('close')}>Clôturer l’événement</Button>}
        </div>
      )}

      <Card>
        <div className="grid gap-6 sm:grid-cols-2">
          <Block icon={<CalendarClock className="h-6 w-6" />} label="Horaires">{formatTime(sheet.startTime)} – {formatTime(sheet.endTime)}</Block>
          <Block icon={<Users className="h-6 w-6" />} label="Nombre de personnes">{sheet.guestCount}</Block>
          <Block icon={<MapPin className="h-6 w-6" />} label="Lieu">
            {sheet.location}
            {sheet.location && <a href={routeUrl(sheet.location)} target="_blank" rel="noreferrer" className="mt-1 flex min-h-11 items-center text-base font-medium text-accent underline print:hidden">Ouvrir l’itinéraire</a>}
          </Block>
          <Block icon={<Phone className="h-6 w-6" />} label="Contact sur place">{sheet.onsiteContact ?? <span className="font-normal text-muted">Non renseigné</span>}</Block>
        </div>
      </Card>

      {sheet.notes && (
        <Card title="Remarques utiles">
          <p className="flex gap-3 text-lg"><StickyNote className="mt-1 h-5 w-5 shrink-0 text-muted" aria-hidden /> {sheet.notes}</p>
        </Card>
      )}

      <Card title="Menu">
        {sheet.menu.length === 0 ? (
          <p className="text-muted">Le menu n’est pas encore détaillé.</p>
        ) : (
          <ul className="divide-y divide-line">
            {sheet.menu.map((m, i) => (
              <li key={i} className="flex items-start justify-between gap-3 py-2 text-lg">
                <span className="flex gap-2"><UtensilsCrossed className="mt-1.5 h-4 w-4 shrink-0 text-muted" aria-hidden /> {m.label}</span>
                <span className="shrink-0 text-muted">{formatQuantity(m.quantity)} {m.unit === 'personne' ? '' : m.unit}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Équipe affectée">
        {sheet.staff.length === 0 && sheet.vehicles.length === 0 ? (
          <p className="text-muted">Personne n’est encore affecté à cet événement.</p>
        ) : (
          <>
            <ul className="divide-y divide-line">
              {sheet.staff.map((s, i) => (
                <li key={i} className="flex justify-between gap-3 py-2 text-lg"><span>{s.name}</span><span className="text-muted">{ASSIGN_ROLE_LABELS[s.role]}</span></li>
              ))}
            </ul>
            {sheet.vehicles.length > 0 && (
              <p className="mt-3 flex items-start gap-2 text-lg"><Truck className="mt-1 h-5 w-5 shrink-0 text-muted" aria-hidden /> {sheet.vehicles.map((v) => `${v.name} (${v.plate})`).join(', ')}</p>
            )}
          </>
        )}
      </Card>

      <ReportSection eventId={sheet.id} status={sheet.status} assignedMaitreHotel={sheet.actions.assignedMaitreHotel} />

      {canSeeFull && <Link to={`/dossiers/${sheet.id}`} className="inline-flex min-h-11 items-center text-accent underline print:hidden">Voir le dossier complet (devis et prix)</Link>}

      <ConfirmModal
        open={confirm === 'start'}
        title="Démarrer l’événement ?"
        message="Le statut passera à « En cours ». À utiliser le jour J, à l’arrivée de l’équipe sur place."
        confirmLabel="Démarrer l’événement"
        onConfirm={() => act('start')}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmModal
        open={confirm === 'close'}
        title="Clôturer l’événement ?"
        message="Le statut passera à « Clôturé » et le dossier sera transmis à la facturation. Cette action ne peut pas être annulée."
        confirmLabel="Clôturer l’événement"
        onConfirm={() => act('close')}
        onCancel={() => setConfirm(null)}
      />
    </div>
  )
}
