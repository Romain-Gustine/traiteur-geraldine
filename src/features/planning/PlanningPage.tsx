import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, MapPin, Navigation, Printer } from 'lucide-react'
import { getMyPlanning, type PlanningItem } from '../../data/planning'
import { ASSIGN_ROLE_LABELS } from '../../domain/assignments'
import { routeUrl } from '../../domain/eventTitle'
import { formatTime, formatWeekdayShort } from '../../domain/format'
import { PLANNING_RANGE_LABELS, type PlanningRange } from '../../domain/planning'
import { Button, Card, EmptyState, PageHeader, Tabs, buttonClass, usePaged, useToast } from '../../ui'
import { useAuth } from '../auth/AuthContext'
import { TourList } from './TourList'

// US5 et 6.1 : le terrain. Une carte par événement, avec l'heure, le lieu et l'itinéraire ; le reste est sur la fiche.
// Le chauffeur voit « Ma tournée du jour » à la place d'« Aujourd'hui ».
export function PlanningPage() {
  const { profile } = useAuth()
  const toast = useToast()
  const isManager = profile?.role === 'maitre_hotel'
  const isDriver = profile?.fieldSubtype === 'chauffeur'
  const ranges: PlanningRange[] = isManager ? ['today', 'tomorrow', 'week', 'upcoming'] : ['today', 'tomorrow', 'week']
  const [range, setRange] = useState<PlanningRange>('today')
  const [items, setItems] = useState<PlanningItem[] | null>(null)
  const tour = isDriver && range === 'today'

  useEffect(() => {
    if (tour) return
    setItems(null)
    getMyPlanning(range).then((r) => setItems(r.items)).catch(() => {
      setItems([])
      toast.error('Impossible de charger votre planning. Réessayez dans un instant.')
    })
  }, [range, tour, toast])
  const { shown, more } = usePaged(items ?? [], 8, range)

  const title = tour ? 'Ma tournée du jour' : isManager ? 'Mes événements' : 'Mon planning'
  const showDate = range === 'week' || range === 'upcoming'

  return (
    <div className="space-y-5">
      <p className="hidden text-lg print:block">Traiteur Géraldine, {profile?.firstName} {profile?.lastName}, {PLANNING_RANGE_LABELS[range].toLowerCase()}</p>
      <PageHeader title={title}>
        <Button className="max-md:hidden print:hidden" icon={<Printer className="h-5 w-5" aria-hidden />} onClick={() => window.print()}>Imprimer</Button>
      </PageHeader>
      <Tabs label="Période" value={range} onChange={setRange} tabs={ranges.map((r) => ({ id: r, label: PLANNING_RANGE_LABELS[r] }))} />

      {tour ? <TourList /> : items === null ? <p>Chargement…</p> : items.length === 0 ? (
        <EmptyState title="Rien de prévu" text={range === 'today' ? 'Vous ne travaillez pas aujourd’hui.' : 'Vous n’êtes affecté à aucun événement sur cette période.'} />
      ) : (
        <ul className="space-y-4">
          {shown.map((i) => (
            <li key={i.eventId} className="print:break-inside-avoid">
              <Card className="relative hover:bg-accent-soft">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    {showDate && <p className="text-lg font-semibold">{formatWeekdayShort(i.eventDate)}</p>}
                    <p className="text-3xl font-semibold tabular-nums">{formatTime(i.startTime)} – {formatTime(i.endTime)}</p>
                    {/* Lien étiré : toute la carte est cliquable, sans imbriquer deux liens. */}
                    <h2 className="mt-1"><Link to={`/fiche/${i.eventId}`} className="after:absolute after:inset-0 after:content-['']">{i.title}</Link></h2>
                    {i.role && !isManager && <p>{ASSIGN_ROLE_LABELS[i.role]}</p>}
                  </div>
                  <ChevronRight className="h-7 w-7 shrink-0 print:hidden" aria-hidden />
                </div>
                <p className="mt-2 flex items-start gap-2 text-lg"><MapPin className="mt-0.5 h-6 w-6 shrink-0" aria-hidden /> {i.location}</p>
                {i.location && <a href={routeUrl(i.location)} target="_blank" rel="noreferrer" className={buttonClass('secondary', 'relative z-10 mt-3 max-md:w-full print:hidden')}><Navigation className="h-5 w-5" aria-hidden /> Itinéraire</a>}
              </Card>
            </li>
          ))}
        </ul>
      )}
      {!tour && more}
    </div>
  )
}
