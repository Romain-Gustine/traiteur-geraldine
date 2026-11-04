import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { getWeekPlanning, type WeekDay } from '../../data/assignments'
import { addDays, mondayOf } from '../../domain/dates'
import { ASSIGN_ROLE_LABELS } from '../../domain/assignments'
import { formatDate, formatTime, formatWeekdayShort, todayIso } from '../../domain/format'
import { Badge, Button, Card, useToast } from '../../ui'
import { CoverageChips } from './CoverageChips'

// US7-6 : vue de la semaine (lundi → dimanche) pour la logistique : qui est affecté où.
export function WeekPlanningPage() {
  const toast = useToast()
  const [start, setStart] = useState(mondayOf(todayIso()))
  const [days, setDays] = useState<WeekDay[] | null>(null)

  useEffect(() => {
    setDays(null)
    getWeekPlanning(start).then((r) => setDays(r.days)).catch(() => {
      setDays([])
      toast.error('Impossible de charger le planning de la semaine.')
    })
  }, [start, toast])

  return (
    <div className="space-y-6">
      <h1 className="text-4xl">Planning de la semaine</h1>
      <div className="flex flex-wrap items-center gap-3">
        <Button icon={<ChevronLeft className="h-5 w-5" aria-hidden />} onClick={() => setStart(addDays(start, -7))}>Semaine précédente</Button>
        <p className="font-medium">Du {formatDate(start)} au {formatDate(addDays(start, 6))}</p>
        <Button onClick={() => setStart(addDays(start, 7))}>Semaine suivante <ChevronRight className="h-5 w-5" aria-hidden /></Button>
        <Button variant="ghost" onClick={() => setStart(mondayOf(todayIso()))}>Cette semaine</Button>
      </div>
      {days === null ? (
        <p className="text-muted">Chargement…</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {days.map((d) => (
            <Card key={d.date} title={formatWeekdayShort(d.date)}>
              {d.events.length === 0 ? (
                <p className="text-muted">Aucun événement.</p>
              ) : (
                <ul className="space-y-4">
                  {d.events.map((e) => (
                    <li key={e.id} className="space-y-2 border-b border-line pb-4 last:border-0 last:pb-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Link to={`/affectations/${e.id}`} className="font-medium text-accent underline">{e.title}</Link>
                        {e.complete ? <Badge tone="ok">Complet</Badge> : <Badge tone="warn">À compléter</Badge>}
                      </div>
                      <p className="text-sm text-muted">{formatTime(e.startTime)}–{formatTime(e.endTime)} · {e.location}</p>
                      <CoverageChips lines={e.coverage} />
                      {(e.people.length > 0 || e.vehicles.length > 0) && (
                        <p className="text-sm">
                          {e.people.map((p) => `${p.name} (${ASSIGN_ROLE_LABELS[p.role].toLowerCase()})`).join(', ')}
                          {e.vehicles.length > 0 && <span className="text-muted"> · Véhicules : {e.vehicles.join(', ')}</span>}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
