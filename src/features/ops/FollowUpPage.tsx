import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { listFollowed, type FollowedEvent } from '../../data/ops'
import { formatTime, formatWeekdayShort, todayIso } from '../../domain/format'
import { issuesOf } from '../../domain/followUp'
import { eventPath } from '../../domain/roles'
import { Badge, Card, EmptyState, PageHeader, Search, TONES, Tabs, matches, usePaged, useToast } from '../../ui'
import { useAuth } from '../auth/AuthContext'

type Tab = 'jour' | 'traiter' | 'tous'

// 6.5 : « Suivi des événements ». Une question : quels événements sont prêts, et que manque-t-il aux autres ?
export function FollowUpPage() {
  const toast = useToast()
  const { profile } = useAuth()
  const [events, setEvents] = useState<FollowedEvent[] | null>(null)
  const [tab, setTab] = useState<Tab>('jour')
  const [query, setQuery] = useState('')

  useEffect(() => {
    const load = () => listFollowed().then(setEvents).catch(() => {
      setEvents((e) => e ?? [])
      toast.error('Impossible de charger le suivi des événements.')
    })
    void load()
    const timer = setInterval(load, 30_000) // les départs et les listes se mettent à jour seuls
    return () => clearInterval(timer)
  }, [toast])

  const today = todayIso()
  const rows = (events ?? []).map((e) => ({ ...e, issues: issuesOf(e, today) }))
  const urgent = rows.filter((e) => e.issues.some((i) => i.level !== 'info'))
  const ofDay = rows.filter((e) => e.eventDate === today)
  const list = (tab === 'jour' ? ofDay : tab === 'traiter' ? urgent : rows).filter((e) => matches(query, e.title, e.reference, e.location))
  const { shown, more } = usePaged(list, 6, `${tab}${query}`)
  if (!profile) return null

  return (
    <div className="space-y-5">
      <PageHeader title="Suivi des événements" />
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <Tabs label="Événements" value={tab} onChange={setTab} tabs={[{ id: 'jour', label: 'Aujourd’hui', count: ofDay.length }, { id: 'traiter', label: 'À traiter', count: urgent.length, tone: urgent.length > 0 ? 'warn' : undefined }, { id: 'tous', label: '14 jours', count: rows.length }]} />
        <Search className="lg:ml-auto lg:w-80" label="Client, lieu ou référence" value={query} onChange={setQuery} />
      </div>
      {events === null ? <p>Chargement…</p> : list.length === 0 ? <EmptyState title={tab === 'traiter' ? 'Rien à traiter' : 'Aucun événement'} /> : (
        <ul className="space-y-3">
          {shown.map((e) => {
            const worst = e.issues.some((i) => i.level === 'danger') ? 'danger' : e.issues.some((i) => i.level === 'warn') ? 'warn' : undefined
            return (
              <li key={e.id}>
                <Link to={eventPath(profile.role, e.id)} className="block rounded-ui">
                  <Card tone={worst} className="flex items-center gap-4 hover:bg-accent-soft">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
                        <div className="min-w-0"><h2>{e.title}</h2><p>{e.eventDate === today ? 'Aujourd’hui' : formatWeekdayShort(e.eventDate)}, {formatTime(e.startTime)} · {e.maitreHotel ? `Maître d’hôtel : ${e.maitreHotel}` : 'Maître d’hôtel à choisir'}</p></div>
                        {e.status === 'en_cours' ? <Badge tone="ok">En cours</Badge> : e.departedAt && !e.departureNote ? <Badge tone="ok">Livraison partie</Badge> : e.issues.length === 0 ? <Badge tone="ok">Tout est prêt</Badge> : null}
                      </div>
                      {e.issues.length > 0 && (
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
