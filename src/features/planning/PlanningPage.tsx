import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, MapPin, Navigation, Printer } from 'lucide-react'
import { getMyPlanning, type PlannedShift, type PlanningItem } from '../../data/planning'
import { ASSIGN_ROLE_LABELS } from '../../domain/assignments'
import { routeUrl } from '../../domain/eventTitle'
import { formatTime, formatWeekdayShort } from '../../domain/format'
import { PLANNING_RANGE_LABELS, type PlanningRange } from '../../domain/planning'
import { Button, Card, EmptyState, PageHeader, Tabs, buttonClass, usePaged, useToast } from '../../ui'
import { useAuth } from '../auth/AuthContext'
import { TourList } from './TourList'

const Row = ({ day, hours, children }: { day?: string; hours: { start: string; end: string }; children: ReactNode }) => (
  <>
    {day && <p className="font-semibold">{formatWeekdayShort(day)}</p>}
    <p className="text-2xl font-semibold leading-tight tabular-nums">{formatTime(hours.start)} – {formatTime(hours.end)}</p>
    {children}
  </>
)

// US5, 6.2 et 6.6 : le terrain. Une carte par jour de travail : mes heures, le lieu, l'itinéraire ; le reste est sur la fiche.
// Le chauffeur voit « Ma tournée du jour », et ses autres jours sans fiche d'événement.
export function PlanningPage() {
  const { profile } = useAuth()
  const toast = useToast()
  const isManager = profile?.role === 'maitre_hotel'
  const isDriver = profile?.fieldSubtype === 'chauffeur'
  const ranges: PlanningRange[] = isManager ? ['today', 'tomorrow', 'week', 'upcoming'] : ['today', 'tomorrow', 'week']
  const [range, setRange] = useState<PlanningRange>('today')
  const [data, setData] = useState<{ items: PlanningItem[]; shifts: PlannedShift[] } | null>(null)
  // Un flexi-job qui conduit aujourd'hui a la même tournée qu'un chauffeur.
  const tour = range === 'today' && (isDriver || (data?.items.some((i) => i.role === 'chauffeur') ?? false))

  useEffect(() => {
    if (isDriver && range === 'today') return
    setData(null)
    getMyPlanning(range).then(setData).catch(() => {
      setData({ items: [], shifts: [] })
      toast.error('Impossible de charger votre planning. Réessayez dans un instant.')
    })
  }, [range, isDriver, toast])

  type Entry = { key: string; day: string; start: string; item?: PlanningItem; shift?: PlannedShift }
  const entries: Entry[] = data ? [
    ...data.items.map((i) => ({ key: i.eventId, day: i.eventDate, start: i.hours.start, item: i })),
    ...data.shifts.map((s) => ({ key: s.id, day: s.day, start: s.start, shift: s })),
  ].sort((a, b) => a.day.localeCompare(b.day) || a.start.localeCompare(b.start)) : []
  const { shown, more } = usePaged(entries, 6, range)
  const showDate = range === 'week' || range === 'upcoming'

  return (
    <div className="space-y-5">
      <p className="hidden text-lg print:block">Traiteur Géraldine, {profile?.firstName} {profile?.lastName}, {PLANNING_RANGE_LABELS[range].toLowerCase()}</p>
      <PageHeader title={tour ? 'Ma tournée du jour' : isManager ? 'Mes événements' : 'Mon planning'}>
        <Button className="max-md:hidden print:hidden" icon={<Printer className="h-5 w-5" aria-hidden />} onClick={() => window.print()}>Imprimer</Button>
      </PageHeader>
      <Tabs label="Période" value={range} onChange={setRange} tabs={ranges.map((r) => ({ id: r, label: PLANNING_RANGE_LABELS[r] }))} />

      {tour ? <TourList /> : data === null ? <p>Chargement…</p> : entries.length === 0 ? (
        <EmptyState title="Rien de prévu" text={range === 'today' ? 'Vous ne travaillez pas aujourd’hui.' : 'Rien n’est planifié sur cette période.'} />
      ) : (
        <ul className="space-y-3">
          {shown.map(({ key, item: i, shift: s }) => (
            <li key={key} className="print:break-inside-avoid">
              {s ? <Card><Row day={showDate ? s.day : undefined} hours={s}><h2 className="mt-1">{s.placeLabel}</h2></Row>{s.place === 'cuisine' && <Link to="/cuisine" className={buttonClass('secondary', 'mt-3 max-md:w-full')}>Voir les plats à préparer</Link>}</Card> : i && (
                <Card className={i.role === 'chauffeur' ? '' : 'relative hover:bg-accent-soft'}>
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <Row day={showDate ? i.eventDate : undefined} hours={i.hours}>
                        {/* Lien étiré : toute la carte est cliquable, sans imbriquer deux liens. */}
                        <h2 className="mt-1">{i.role === 'chauffeur' ? 'Livraison' : <Link to={`/fiche/${i.eventId}`} className="after:absolute after:inset-0 after:rounded-ui after:content-['']">{i.title}</Link>}</h2>
                        <p className="mt-1 flex items-start gap-2"><MapPin className="mt-0.5 h-5 w-5 shrink-0" aria-hidden /> <span>{i.location}{i.role && !isManager && i.role !== 'chauffeur' ? `, ${ASSIGN_ROLE_LABELS[i.role].toLowerCase()}` : ''}</span></p>
                      </Row>
                    </div>
                    {i.role !== 'chauffeur' && <ChevronRight className="h-7 w-7 shrink-0 print:hidden" aria-hidden />}
                  </div>
                  {i.location && <a href={routeUrl(i.location)} target="_blank" rel="noreferrer" className={buttonClass('secondary', 'relative z-10 mt-3 max-md:w-full print:hidden')}><Navigation className="h-5 w-5" aria-hidden /> Itinéraire</a>}
                </Card>
              )}
            </li>
          ))}
        </ul>
      )}
      {!tour && more}
    </div>
  )
}
