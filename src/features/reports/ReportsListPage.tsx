import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { listSentReports, type SentReport } from '../../data/reports'
import { formatDate } from '../../domain/format'
import { eventPath } from '../../domain/roles'
import { Badge, Disclosure, EmptyState, PageHeader, Search, Tabs, buttonClass, matches, usePaged } from '../../ui'
import { useAuth } from '../auth/AuthContext'
import { ReportView } from './ReportSection'

// US2 : rapports envoyés par les maîtres d'hôtel. Une ligne par rapport, le texte se déplie.
export function ReportsListPage() {
  const { profile } = useAuth()
  const [items, setItems] = useState<SentReport[] | null>(null)
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<'tous' | 'incidents'>('tous')
  useEffect(() => {
    listSentReports().then(setItems).catch(() => setItems([]))
  }, [])
  const list = (items ?? []).filter((r) => (tab === 'tous' || r.hasIncidents) && matches(query, r.title, r.reference, r.author, formatDate(r.eventDate)))
  const { shown, more } = usePaged(list, 15, `${tab}${query}`)
  if (!profile) return null

  return (
    <div className="space-y-5">
      <PageHeader title="Rapports d’événements" />
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <Tabs label="Rapports" value={tab} onChange={setTab} tabs={[{ id: 'tous', label: 'Tous', count: items?.length ?? 0 }, { id: 'incidents', label: 'Avec incident', count: (items ?? []).filter((r) => r.hasIncidents).length }]} />
        <Search className="lg:ml-auto lg:w-80" label="Client, date ou référence" value={query} onChange={setQuery} />
      </div>
      {items === null ? <p>Chargement…</p> : list.length === 0 ? (
        <EmptyState title="Aucun rapport" text={items.length === 0 ? 'Les rapports des maîtres d’hôtel apparaissent ici dès leur envoi.' : 'Essayez avec moins de mots, ou regardez tous les rapports.'} />
      ) : (
        <ul className="space-y-3">
          {shown.map((r) => (
            <li key={r.id}>
              <Disclosure summary={
                <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-1">
                  <span><span className="block text-lg">{r.title}</span><span className="text-sm font-normal">{formatDate(r.eventDate)} · {r.reference}</span></span>
                  {r.hasIncidents ? <Badge tone="warn">Incident signalé</Badge> : <Badge tone="ok">Aucun incident</Badge>}
                </span>
              }>
                <ReportView r={r} />
                <Link className={buttonClass('secondary', 'mt-4')} to={eventPath(profile.role, r.eventId)}>Ouvrir l’événement</Link>
              </Disclosure>
            </li>
          ))}
        </ul>
      )}
      {more}
    </div>
  )
}
