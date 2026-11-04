import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDownUp, FilePlus2 } from 'lucide-react'
import { listEvents, type EventRecord } from '../../data/events'
import { matchesSearch, matchesStatus, sortByDate } from '../../domain/eventSearch'
import { formatDate } from '../../domain/format'
import { SERVICE_TYPE_LABELS } from '../../domain/serviceTypes'
import { EVENT_STATUSES, STATUS_LABELS, type EventStatus } from '../../domain/statuses'
import { Badge, Button, EmptyState, Input, Select, StatusBadge, Table, useToast, type Column } from '../../ui'

const clientName = (e: EventRecord) => (e.client ? `${e.client.firstName} ${e.client.lastName}${e.client.company ? ` ${e.client.company}` : ''}` : '')

// US12-4 : liste des dossiers, recherche (client, date, référence), filtre par statut, tri par date.
export function EventsListPage() {
  const toast = useToast()
  const [events, setEvents] = useState<EventRecord[] | null>(null)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<EventStatus | 'tous'>('tous')
  const [direction, setDirection] = useState<'asc' | 'desc'>('asc')

  useEffect(() => {
    listEvents().then(setEvents).catch(() => {
      setEvents([])
      toast.error('Impossible de charger les dossiers. Réessayez dans un instant.')
    })
  }, [toast])

  const rows = useMemo(() => {
    const filtered = (events ?? []).filter((e) => {
      const s = { reference: e.reference, status: e.status, eventDate: e.eventDate, clientName: clientName(e) }
      return matchesSearch(s, query) && matchesStatus(s, status)
    })
    return sortByDate(filtered, direction)
  }, [events, query, status, direction])

  const columns: Column<EventRecord>[] = [
    { header: 'Référence', cell: (e) => <Link className="font-medium text-accent underline" to={`/dossiers/${e.id}`}>{e.reference}</Link> },
    { header: 'Client', cell: (e) => clientName(e) || <span className="text-muted">Client à choisir</span> },
    { header: 'Date', cell: (e) => formatDate(e.eventDate) },
    { header: 'Lieu', cell: (e) => e.location ?? '—' },
    { header: 'Prestation', cell: (e) => (e.serviceType ? SERVICE_TYPE_LABELS[e.serviceType] : '—') },
    { header: 'Statut', cell: (e) => <span className="flex flex-wrap items-center gap-2"><StatusBadge status={e.status} />{e.invoiceNumber && <Badge tone="ok">Facturé</Badge>}</span> },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-4xl">Dossiers</h1>
        <Link to="/dossiers/nouveau" className="inline-flex min-h-14 items-center gap-2 rounded-ui bg-accent px-6 font-medium text-accent-contrast hover:bg-accent-hover md:min-h-11">
          <FilePlus2 className="h-5 w-5" aria-hidden /> Nouvelle demande
        </Link>
      </div>

      <div className="grid gap-4 md:grid-cols-[1fr_14rem_auto] md:items-end">
        <Input label="Rechercher" hint="Nom du client, date (JJ/MM/AAAA) ou référence" value={query} onChange={(e) => setQuery(e.target.value)} />
        <Select label="Statut" value={status} onChange={(e) => setStatus(e.target.value as EventStatus | 'tous')}>
          <option value="tous">Tous les statuts</option>
          {EVENT_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
        </Select>
        <Button icon={<ArrowDownUp className="h-5 w-5" aria-hidden />} onClick={() => setDirection((d) => (d === 'asc' ? 'desc' : 'asc'))}>
          Date : {direction === 'asc' ? 'plus proche d’abord' : 'plus lointaine d’abord'}
        </Button>
      </div>

      {events === null ? (
        <p className="text-muted">Chargement…</p>
      ) : rows.length === 0 ? (
        <EmptyState
          title="Aucun dossier à afficher"
          text={events.length === 0 ? 'Enregistrez votre première demande client pour commencer.' : 'Aucun dossier ne correspond à votre recherche. Essayez avec moins de mots ou changez de statut.'}
        />
      ) : (
        <Table caption="Liste des dossiers" columns={columns} rows={rows} rowKey={(e) => e.id} />
      )}
    </div>
  )
}
