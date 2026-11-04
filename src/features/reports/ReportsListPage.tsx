import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { listSentReports, type SentReport } from '../../data/reports'
import { formatDate } from '../../domain/format'
import { eventPath } from '../../domain/roles'
import { Badge, Card, EmptyState } from '../../ui'
import { useAuth } from '../auth/AuthContext'
import { ReportView } from './ReportSection'

// US2 : rapports envoyés par les maîtres d'hôtel, lisibles par commercial, RH, administrateur et facturation.
export function ReportsListPage() {
  const { profile } = useAuth()
  const [items, setItems] = useState<SentReport[] | null>(null)
  useEffect(() => {
    listSentReports().then(setItems).catch(() => setItems([]))
  }, [])
  if (!profile) return null

  return (
    <div className="space-y-6">
      <h1 className="text-4xl">Rapports d’événements</h1>
      {items === null ? (
        <p className="text-muted">Chargement…</p>
      ) : items.length === 0 ? (
        <EmptyState title="Aucun rapport envoyé" text="Les rapports des maîtres d’hôtel apparaissent ici dès leur envoi." />
      ) : (
        <ul className="space-y-3">
          {items.map((r) => (
            <li key={r.id}>
              <Card>
                <details>
                  <summary className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-3">
                    <span>
                      <span className="text-xl font-medium">{r.title}</span>
                      <span className="block text-sm text-muted">{r.reference} · {formatDate(r.eventDate)} · {r.author}</span>
                    </span>
                    {r.hasIncidents ? <Badge tone="warn">Incidents signalés</Badge> : <Badge tone="ok">Aucun incident</Badge>}
                  </summary>
                  <div className="mt-4 border-t border-line pt-4">
                    <ReportView r={r} />
                    <Link className="mt-3 inline-flex min-h-11 items-center text-accent underline" to={eventPath(profile.role, r.eventId)}>Ouvrir le dossier</Link>
                  </div>
                </details>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
