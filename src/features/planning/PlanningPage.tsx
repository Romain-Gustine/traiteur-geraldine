import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, MapPin, Printer, Truck } from 'lucide-react'
import { getMyPlanning, type PlanningItem } from '../../data/planning'
import { ASSIGN_ROLE_LABELS } from '../../domain/assignments'
import { routeUrl } from '../../domain/eventTitle'
import { formatDate, formatTime, formatWeekdayShort } from '../../domain/format'
import { PLANNING_RANGE_LABELS, type PlanningRange } from '../../domain/planning'
import { Button, EmptyState, useToast } from '../../ui'
import { useAuth } from '../auth/AuthContext'

// US5 : mon planning. Peu de texte, grandes cartes entièrement cliquables vers la fiche simplifiée (US1),
// vue imprimable en un clic. « Aujourd'hui » par défaut. Le maître d'hôtel a en plus l'onglet « À venir » (« Mes événements »).
export function PlanningPage() {
  const { profile } = useAuth()
  const toast = useToast()
  const ranges: PlanningRange[] = profile?.role === 'maitre_hotel' ? ['today', 'tomorrow', 'week', 'upcoming'] : ['today', 'tomorrow', 'week']
  const [range, setRange] = useState<PlanningRange>('today')
  const [items, setItems] = useState<PlanningItem[] | null>(null)

  useEffect(() => {
    setItems(null)
    getMyPlanning(range).then((r) => setItems(r.items)).catch(() => {
      setItems([])
      toast.error('Impossible de charger votre planning. Réessayez dans un instant.')
    })
  }, [range, toast])

  const title = profile?.role === 'maitre_hotel' ? 'Mes événements' : 'Mon planning'
  const showDate = range === 'week' || range === 'upcoming'

  return (
    <div className="space-y-6">
      {/* En-tête imprimé : le menu est masqué à l'impression. */}
      <p className="hidden text-lg print:block">Traiteur Géraldine — {title} de {profile?.firstName} {profile?.lastName} — {PLANNING_RANGE_LABELS[range]}</p>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-4xl">{title}</h1>
        <Button className="print:hidden" icon={<Printer className="h-5 w-5" aria-hidden />} onClick={() => window.print()}>Imprimer</Button>
      </div>

      <div role="tablist" aria-label="Période" className="flex flex-wrap gap-2 print:hidden">
        {ranges.map((r) => (
          <button
            key={r}
            type="button"
            role="tab"
            aria-selected={range === r}
            onClick={() => setRange(r)}
            className={`min-h-12 flex-1 rounded-ui border px-4 text-lg font-medium sm:flex-none ${range === r ? 'border-accent bg-accent text-accent-contrast' : 'border-line bg-surface hover:bg-accent-soft'}`}
          >
            {PLANNING_RANGE_LABELS[r]}
          </button>
        ))}
      </div>

      {items === null ? (
        <p className="text-muted">Chargement…</p>
      ) : items.length === 0 ? (
        <EmptyState title="Rien de prévu" text={range === 'today' ? 'Vous n’avez aucune affectation aujourd’hui.' : 'Vous n’avez aucune affectation sur cette période.'} />
      ) : (
        <ul className="space-y-4">
          {items.map((i) => (
            <li key={i.eventId} className="relative rounded-ui border border-line bg-surface p-5 shadow-soft hover:bg-accent-soft print:break-inside-avoid print:shadow-none">
              <p className="text-3xl font-medium">{formatTime(i.startTime)} – {formatTime(i.endTime)}</p>
              {showDate && <p className="text-lg text-muted">{formatWeekdayShort(i.eventDate)} ({formatDate(i.eventDate)})</p>}
              <h2 className="mt-1 text-2xl">
                {/* Lien étiré : toute la carte est cliquable, sans imbriquer deux liens. */}
                <Link to={`/fiche/${i.eventId}`} className="after:absolute after:inset-0 after:content-['']">{i.title}</Link>
              </h2>
              {i.role && <p className="mt-1 inline-block rounded-full bg-accent-soft px-3 py-1 text-base font-medium print:border print:border-line">Votre rôle : {ASSIGN_ROLE_LABELS[i.role]}</p>}
              <p className="mt-3 flex items-start gap-2 text-lg"><MapPin className="mt-1 h-5 w-5 shrink-0" aria-hidden /> {i.location}</p>
              {i.vehicles.length > 0 && <p className="mt-1 flex items-start gap-2 text-lg"><Truck className="mt-1 h-5 w-5 shrink-0" aria-hidden /> {i.vehicles.map((v) => `${v.name} (${v.plate})`).join(', ')}</p>}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                {i.location && (
                  <a href={routeUrl(i.location)} target="_blank" rel="noreferrer" className="relative z-10 inline-flex min-h-11 items-center gap-2 rounded-ui border border-line bg-surface px-4 font-medium text-accent hover:bg-accent-soft print:hidden">
                    <MapPin className="h-5 w-5" aria-hidden /> Itinéraire
                  </a>
                )}
                <span className="inline-flex items-center gap-2 font-medium text-accent print:hidden">Voir la fiche <ArrowRight className="h-5 w-5" aria-hidden /></span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
