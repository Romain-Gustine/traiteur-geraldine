import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarRange, ChevronRight } from 'lucide-react'
import { listAssignable, type AssignEventBrief } from '../../data/assignments'
import { missingText } from '../../domain/assignments'
import { daysBetween } from '../../domain/dates'
import { formatTime, formatWeekdayShort, todayIso } from '../../domain/format'
import { incompleteLevel } from '../../domain/indicators'
import { Badge, Card, EmptyState, PageHeader, Search, Tabs, buttonClass, matches, usePaged, useToast, type Tone } from '../../ui'

// Urgence d'un manque : un événement lointain sans noms n'est pas une alerte (6.5).
export function missingTone(e: Pick<AssignEventBrief, 'complete' | 'eventDate'>): Tone {
  if (e.complete) return 'ok'
  const level = incompleteLevel(daysBetween(todayIso(), e.eventDate))
  return level === 'rouge' ? 'danger' : level === 'orange' ? 'warn' : 'info'
}

// US7 : une question, « à quels événements manque-t-il quelqu'un ? ».
export function AssignmentsPage() {
  const toast = useToast()
  const [events, setEvents] = useState<AssignEventBrief[] | null>(null)
  const [tab, setTab] = useState<'manque' | 'complet'>('manque')
  const [query, setQuery] = useState('')
  useEffect(() => {
    listAssignable().then(setEvents).catch(() => {
      setEvents([])
      toast.error('Impossible de charger les événements à pourvoir.')
    })
  }, [toast])

  const all = events ?? []
  const list = all.filter((e) => e.complete === (tab === 'complet') && matches(query, e.title, e.reference, e.location))
  const { shown, more } = usePaged(list, 8, `${tab}${query}`)

  return (
    <div className="space-y-5">
      <PageHeader title="Affectations">
        <Link to="/planning-semaine" className={buttonClass('secondary')}><CalendarRange className="h-5 w-5" aria-hidden /> Planning de la semaine</Link>
      </PageHeader>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <Tabs label="Événements" value={tab} onChange={setTab} tabs={[{ id: 'manque', label: 'À compléter', count: all.filter((e) => !e.complete).length }, { id: 'complet', label: 'Complets', count: all.filter((e) => e.complete).length }]} />
        <Search className="lg:ml-auto lg:w-80" label="Client, lieu ou référence" value={query} onChange={setQuery} />
      </div>
      {events === null ? <p>Chargement…</p> : list.length === 0 ? (
        <EmptyState title={tab === 'manque' && !query ? 'Toutes les équipes sont complètes' : 'Aucun événement'} text={all.length === 0 ? 'Les événements apparaissent ici dès que leur commande est validée.' : undefined} />
      ) : (
        <ul className="space-y-3">
          {shown.map((e) => {
            const tone = missingTone(e)
            return (
              <li key={e.id}>
                <Link to={`/affectations/${e.id}`} className="block rounded-ui">
                  <Card tone={tone === 'danger' || tone === 'warn' ? tone : undefined} className="flex items-center gap-4 hover:bg-accent-soft">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-6 gap-y-2">
                      <div className="min-w-0">
                        <p className="font-semibold">{formatWeekdayShort(e.eventDate)} · {formatTime(e.startTime)} · {e.guestCount} personnes</p>
                        <h2>{e.title}</h2>
                        <p className="text-sm text-muted">{e.reference}</p>
                      </div>
                      <Badge tone={tone}>{e.complete ? 'Équipe complète' : `Il manque ${missingText(e.coverage)}`}</Badge>
                    </div>
                    <ChevronRight className="h-6 w-6 shrink-0" aria-hidden />
                  </Card>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      {more}
    </div>
  )
}
