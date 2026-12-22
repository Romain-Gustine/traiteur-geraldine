import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChefHat, ChevronRight } from 'lucide-react'
import { getKitchen, type KitchenView } from '../../data/kitchen'
import { listFollowed, type FollowedEvent } from '../../data/ops'
import { formatTime, formatWeekdayShort, todayIso } from '../../domain/format'
import { issuesOf } from '../../domain/followUp'
import { eventPath } from '../../domain/roles'
import { Badge, Card, EmptyState, PageHeader, Search, TONES, Tabs, buttonClass, matches, usePaged, useToast } from '../../ui'
import { useAuth } from '../auth/AuthContext'

type Tab = 'jour' | 'traiter' | 'tous'

// 6.3 : « Suivi des événements ». Une question : quels événements sont prêts, et que manque-t-il aux autres ?
export function FollowUpPage() {
  const toast = useToast()
  const { profile } = useAuth()
  const [events, setEvents] = useState<FollowedEvent[] | null>(null)
  const [kitchen, setKitchen] = useState<KitchenView | null>(null)
  const [tab, setTab] = useState<Tab>('jour')
  const [query, setQuery] = useState('')

  useEffect(() => {
    const load = () => {
      listFollowed().then(setEvents).catch(() => {
        setEvents((e) => e ?? [])
        toast.error('Impossible de charger le suivi des événements.')
      })
      getKitchen().then(setKitchen).catch(() => undefined)
    }
    load()
    const timer = setInterval(load, 15_000) // l'avancement de la cuisine se met à jour seul
    return () => clearInterval(timer)
  }, [toast])

  const today = todayIso()
  const rows = (events ?? []).map((e) => ({ ...e, issues: issuesOf(e, today) }))
  const urgent = rows.filter((e) => e.issues.some((i) => i.level !== 'info'))
  const ofDay = rows.filter((e) => e.eventDate === today)
  const list = (tab === 'jour' ? ofDay : tab === 'traiter' ? urgent : rows).filter((e) => matches(query, e.title, e.reference, e.location))
  const { shown, more } = usePaged(list, 8, `${tab}${query}`)
  if (!profile) return null

  return (
    <div className="space-y-5">
      <PageHeader title="Suivi des événements" />
      {kitchen && kitchen.progress.total > 0 && (
        <Card className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 flex-1 basis-64 items-center gap-4">
            <ChefHat className="h-8 w-8 shrink-0" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-xl font-semibold">Cuisine : {kitchen.progress.done} plats prêts sur {kitchen.progress.total}</p>
              <div className="mt-2 h-3 max-w-md overflow-hidden rounded-full border border-control bg-tint" aria-hidden>
                <div className="h-full bg-accent" style={{ width: `${(kitchen.progress.done / kitchen.progress.total) * 100}%` }} />
              </div>
            </div>
          </div>
          <Link to="/cuisine/tablette" className={buttonClass('secondary')}>Voir la cuisine</Link>
        </Card>
      )}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <Tabs label="Événements" value={tab} onChange={setTab} tabs={[
          { id: 'jour', label: 'Aujourd’hui', count: ofDay.length },
          { id: 'traiter', label: 'À traiter', count: urgent.length, tone: urgent.length > 0 ? 'warn' : undefined },
          { id: 'tous', label: '14 jours', count: rows.length },
        ]} />
        <Search className="lg:ml-auto lg:w-80" label="Client, lieu ou référence" value={query} onChange={setQuery} />
      </div>
      {events === null ? <p>Chargement…</p> : list.length === 0 ? (
        <EmptyState title={tab === 'traiter' ? 'Rien à traiter' : 'Aucun événement'} text={tab === 'traiter' ? 'Aucun événement ne demande votre attention.' : 'Aucune commande ne correspond.'} />
      ) : (
        <ul className="space-y-3">
          {shown.map((e) => {
            const main = e.issues.filter((i) => i.level !== 'info')
            const tone = main.some((i) => i.level === 'danger') ? 'danger' : main.length > 0 ? 'warn' : undefined
            return (
              <li key={e.id}>
                <Link to={eventPath(profile.role, e.id)} className="block rounded-ui">
                  <Card tone={tone} className="flex items-center gap-4 hover:bg-accent-soft">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{tab !== 'jour' && `${formatWeekdayShort(e.eventDate)} · `}{formatTime(e.startTime)} · {e.guestCount} personnes</p>
                      <h2>{e.title}</h2>
                      {e.issues.length === 0 ? <div className="mt-2"><Badge tone="ok">Tout est prêt</Badge></div> : (
                        <ul className="mt-2 space-y-1">
                          {e.issues.map((i) => {
                            const { Icon, text } = TONES[i.level]
                            return <li key={i.text} className="flex items-start gap-2"><Icon className={`mt-0.5 h-5 w-5 shrink-0 ${text}`} aria-hidden /> {i.text}</li>
                          })}
                        </ul>
                      )}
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
