import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { getWeekPlanning, type WeekDay } from '../../data/assignments'
import { ASSIGN_ROLE_LABELS, missingText } from '../../domain/assignments'
import { addDays, mondayOf } from '../../domain/dates'
import { formatDate, formatTime, formatWeekdayShort, todayIso } from '../../domain/format'
import { Badge, Button, Disclosure, EmptyState, PageHeader, Tabs, buttonClass, useToast } from '../../ui'
import { missingTone } from './AssignmentsPage'
import { TeamDay } from './TeamDay'

const DAY = /^\d{4}-\d{2}-\d{2}$/

// US7-6 et 6.2 : la semaine, un jour à la fois. Deux regards : les événements du jour, ou les personnes et leurs heures.
export function WeekPlanningPage() {
  const toast = useToast()
  const today = todayIso()
  const [params] = useSearchParams()
  const asked = params.get('jour')
  const week = params.get('semaine')
  const first = asked && DAY.test(asked) ? asked : week && DAY.test(week) && week !== mondayOf(today) ? week : today
  const [start, setStart] = useState(mondayOf(first))
  const [days, setDays] = useState<WeekDay[] | null>(null)
  const [day, setDay] = useState(first)
  const [view, setView] = useState<'evenements' | 'equipe'>(asked ? 'equipe' : 'evenements')

  useEffect(() => {
    getWeekPlanning(start).then((r) => {
      setDays(r.days)
      setDay((d) => (r.days.some((x) => x.date === d) ? d : (r.days.find((x) => x.date === todayIso()) ?? r.days.find((x) => x.events.length > 0) ?? r.days[0]).date))
    }).catch(() => {
      setDays([])
      toast.error('Impossible de charger le planning de la semaine.')
    })
  }, [start, toast])
  const events = days?.find((d) => d.date === day)?.events ?? []

  return (
    <div className="space-y-5">
      <PageHeader title="Planning de la semaine" text={`Du ${formatDate(start)} au ${formatDate(addDays(start, 6))}`}>
        <Button aria-label="Semaine précédente" onClick={() => setStart(addDays(start, -7))}><ChevronLeft className="h-5 w-5" aria-hidden /></Button>
        <Button onClick={() => { setStart(mondayOf(today)); setDay(today) }}>Cette semaine</Button>
        <Button aria-label="Semaine suivante" onClick={() => setStart(addDays(start, 7))}><ChevronRight className="h-5 w-5" aria-hidden /></Button>
      </PageHeader>
      {days === null ? <p>Chargement…</p> : days.length === 0 ? <EmptyState title="Planning indisponible" text="Réessayez dans un instant." /> : (
        <>
          <Tabs label="Jour" value={day} onChange={setDay} tabs={days.map((d) => ({ id: d.date, label: d.date === today ? 'Aujourd’hui' : formatWeekdayShort(d.date), count: d.events.length, tone: d.events.some((e) => !e.complete && missingTone(e) !== 'info') ? 'warn' as const : undefined }))} />
          <Tabs label="Affichage" value={view} onChange={setView} tabs={[{ id: 'evenements', label: 'Événements' }, { id: 'equipe', label: 'Équipe et heures' }]} />
          {view === 'equipe' ? <TeamDay key={day} day={day} /> : events.length === 0 ? <EmptyState title="Aucun événement ce jour" /> : (
            <ul className="space-y-3">
              {events.map((e) => (
                <li key={e.id}>
                  <Disclosure summary={
                    <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-1">
                      <span><span className="mr-3 text-lg tabular-nums">{formatTime(e.startTime)}</span>{e.title}</span>
                      <Badge tone={missingTone(e)}>{e.complete ? 'Équipe complète' : `Il manque ${missingText(e.coverage)}`}</Badge>
                    </span>
                  }>
                    <p>{formatTime(e.startTime)} – {formatTime(e.endTime)}, {e.location}</p>
                    {e.people.length > 0 ? <ul className="mt-3 grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">{e.people.map((p) => <li key={p.name} className="border-b border-line py-1.5"><strong>{p.name}</strong>, {ASSIGN_ROLE_LABELS[p.role].toLowerCase()}</li>)}</ul> : <p className="mt-3">Personne n’est encore affecté.</p>}
                    {e.vehicles.length > 0 && <p className="mt-3">Véhicules : {e.vehicles.join(', ')}</p>}
                    <Link to={`/affectations/${e.id}`} className={buttonClass('secondary', 'mt-4')}>Affecter l’équipe</Link>
                  </Disclosure>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
