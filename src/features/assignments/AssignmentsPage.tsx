import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { listAssignable, type AssignEventBrief } from '../../data/assignments'
import { formatTime, formatWeekdayShort } from '../../domain/format'
import { Badge, Card, EmptyState, StatusBadge, useToast } from '../../ui'
import type { EventStatus } from '../../domain/statuses'
import { CoverageChips } from './CoverageChips'

// US7 : événements Commandé ou En cours à pourvoir, avec la couverture du besoin.
export function AssignmentsPage() {
  const toast = useToast()
  const [events, setEvents] = useState<AssignEventBrief[] | null>(null)
  useEffect(() => {
    listAssignable().then(setEvents).catch(() => {
      setEvents([])
      toast.error('Impossible de charger les événements à pourvoir.')
    })
  }, [toast])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl">Affectations</h1>
        <p className="mt-2 text-muted">Choisissez un événement pour affecter le personnel et les véhicules, une seule fois.</p>
      </div>
      {events === null ? (
        <p className="text-muted">Chargement…</p>
      ) : events.length === 0 ? (
        <EmptyState title="Aucun événement à pourvoir" text="Les événements apparaissent ici dès que leur commande est validée." />
      ) : (
        <ul className="space-y-3">
          {events.map((e) => (
            <li key={e.id}>
              <Link to={`/affectations/${e.id}`} className="group block rounded-ui focus-visible:outline-accent">
                <Card className="space-y-3 group-hover:bg-accent-soft">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm text-muted">{formatWeekdayShort(e.eventDate)} · {formatTime(e.startTime)}–{formatTime(e.endTime)} · {e.guestCount} personnes</p>
                      <h2 className="text-2xl">{e.title}</h2>
                      <p className="text-sm text-muted">{e.reference} · {e.location}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusBadge status={e.status as EventStatus} />
                      {e.complete ? <Badge tone="ok">Complet</Badge> : <Badge tone="warn">À compléter</Badge>}
                      <ArrowRight className="h-5 w-5 text-accent" aria-hidden />
                    </div>
                  </div>
                  <CoverageChips lines={e.coverage} />
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
