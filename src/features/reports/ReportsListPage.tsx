import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { listReports, type ReportSummary } from '../../data/reports'
import { formatDate } from '../../domain/format'
import { eventPath, type Role } from '../../domain/roles'
import { Badge, Disclosure, EmptyState, PageHeader, Search, Tabs, buttonClass, matches, usePaged } from '../../ui'
import { useAuth } from '../auth/AuthContext'
import { Incidents, Photos, ReportView } from './ReportSection'

const open = (role: Role, id: string) => (role === 'admin_ceo' ? `${eventPath(role, id)}?section=rapport` : eventPath(role, id))

// US2 et 6.5 : une ligne par événement, le rapport, les incidents et les photos se déplient. Les RH ne reçoivent que leurs incidents.
export function ReportsListPage() {
  const { profile } = useAuth()
  const [items, setItems] = useState<ReportSummary[] | null>(null)
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<'incidents' | 'tous'>('tous')
  useEffect(() => {
    listReports().then(setItems).catch(() => setItems([]))
  }, [])
  const withIncident = (items ?? []).filter((r) => r.incidents.length > 0)
  const list = (tab === 'tous' ? (items ?? []) : withIncident).filter((r) => matches(query, r.title, r.reference, r.report?.author, formatDate(r.eventDate)))
  const { shown, more } = usePaged(list, 10, `${tab}${query}`)
  if (!profile) return null
  const hr = profile.role === 'rh_logistique'

  return (
    <div className="space-y-5">
      <PageHeader title={hr ? 'Incidents à suivre' : 'Rapports d’événements'} text={hr ? 'Livraison, matériel et personnel.' : undefined} />
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        {!hr && <Tabs label="Rapports" value={tab} onChange={setTab} tabs={[{ id: 'tous', label: 'Tous', count: items?.length ?? 0 }, { id: 'incidents', label: 'Avec incident', count: withIncident.length }]} />}
        <Search className={hr ? 'w-full max-w-md' : 'lg:ml-auto lg:w-80'} label="Client, date ou référence" value={query} onChange={setQuery} />
      </div>
      {items === null ? <p>Chargement…</p> : list.length === 0 ? (
        <EmptyState title={hr ? 'Aucun incident' : 'Aucun rapport'} text={items.length === 0 ? undefined : 'Essayez avec moins de mots.'} />
      ) : (
        <ul className="space-y-3">
          {shown.map((r) => (
            <li key={r.eventId}>
              <Disclosure summary={
                <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-1">
                  <span><span className="block text-lg">{r.title}</span><span className="text-sm font-normal">{formatDate(r.eventDate)} · {r.reference}{r.photos.length > 0 ? ` · ${r.photos.length} photo${r.photos.length > 1 ? 's' : ''}` : ''}</span></span>
                  <span className="flex flex-wrap gap-2">
                    {r.incidents.length > 0 && <Badge tone="warn">{`${r.incidents.length} incident${r.incidents.length > 1 ? 's' : ''}`}</Badge>}
                    {!hr && <Badge tone={r.report ? 'ok' : 'info'}>{r.report ? 'Rapport reçu' : 'Rapport attendu'}</Badge>}
                  </span>
                </span>
              }>
                <div className="space-y-4">
                  {r.incidents.length > 0 && <Incidents items={r.incidents} />}
                  {r.report && <ReportView r={r.report} />}
                  {r.photos.length > 0 && <Photos items={r.photos} />}
                  <Link className={buttonClass('secondary')} to={open(profile.role, r.eventId)}>Ouvrir l’événement</Link>
                </div>
              </Disclosure>
            </li>
          ))}
        </ul>
      )}
      {more}
    </div>
  )
}
