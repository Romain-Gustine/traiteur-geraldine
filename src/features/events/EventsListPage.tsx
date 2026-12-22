import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { FilePlus2 } from 'lucide-react'
import { listEvents, type EventRecord } from '../../data/events'
import { matchesSearch, matchesStatus, sortByDate, sortFromToday } from '../../domain/eventSearch'
import { formatWeekdayShort, todayIso } from '../../domain/format'
import { QUOTE_STATE_LABELS } from '../../domain/quoteTracking'
import { EVENT_STATUSES, STATUS_LABELS, type EventStatus } from '../../domain/statuses'
import { Badge, EmptyState, PageHeader, Search, StatusBadge, Table, Tabs, buttonClass, usePaged, useToast, type Column } from '../../ui'

export const clientName = (e: Pick<EventRecord, 'client'>) => (e.client ? (e.client.company ?? `${e.client.firstName} ${e.client.lastName}`) : '')
const searchName = (e: EventRecord) => (e.client ? `${e.client.firstName} ${e.client.lastName} ${e.client.company ?? ''}` : '')

// Un devis à relancer se voit tout de suite ; les autres états du devis restent lisibles à côté du statut.
export function DossierStatus({ e }: { e: EventRecord }) {
  if (e.invoiceNumber) return <Badge tone="ok">Facturé</Badge>
  if (e.status === 'devis') return <Badge tone={e.quote.state === 'a_relancer' ? 'warn' : e.quote.state === 'accepte' ? 'ok' : 'info'}>{`Devis : ${QUOTE_STATE_LABELS[e.quote.state].toLowerCase()}`}</Badge>
  return <StatusBadge status={e.status} />
}

type Filter = EventStatus | 'tous' | 'a_relancer'

// US12-4 et 6.1 : liste des dossiers. Ouverte sur aujourd'hui, 6 dossiers, puis « Voir plus ». Les dossiers terminés s'archivent.
export function EventsListPage() {
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [events, setEvents] = useState<EventRecord[] | null>(null)
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<'actifs' | 'archives'>('actifs')
  const [order, setOrder] = useState<'jour' | 'asc' | 'desc'>('jour')
  const asked = params.get('statut') as Filter | null
  const status: Filter = asked === 'a_relancer' || (EVENT_STATUSES as readonly string[]).includes(asked ?? '') ? asked! : 'tous'

  useEffect(() => {
    listEvents().then(setEvents).catch(() => {
      setEvents([])
      toast.error('Impossible de charger les dossiers. Réessayez dans un instant.')
    })
  }, [toast])

  const rows = useMemo(() => {
    const filtered = (events ?? []).filter((e) => {
      const s = { reference: e.reference, status: e.status, eventDate: e.eventDate, clientName: searchName(e) }
      // Une recherche trouve aussi les archives : un ancien dossier n'est jamais perdu.
      const place = query.trim() !== '' || e.archived === (tab === 'archives')
      return place && matchesSearch(s, query) && (status === 'a_relancer' ? e.quote.state === 'a_relancer' && e.status === 'devis' : matchesStatus(s, status))
    })
    return order === 'jour' ? sortFromToday(filtered, todayIso()) : sortByDate(filtered, order)
  }, [events, query, status, order, tab])
  const { shown, more } = usePaged(rows, 6, `${query}${status}${tab}${order}`)
  const count = (archived: boolean) => (events ?? []).filter((e) => e.archived === archived).length

  const columns: Column<EventRecord>[] = [
    {
      header: 'Dossier',
      cell: (e) => (
        <Link className="block py-1 text-accent-ink" to={`/dossiers/${e.id}`}>
          <span className="block text-lg font-semibold leading-tight underline underline-offset-4">{clientName(e) || 'Client à choisir'}</span>
          <span className="text-sm">{e.reference}{e.archived && tab === 'actifs' ? ' · archivé' : ''}</span>
        </Link>
      ),
    },
    { header: 'Date', cell: (e) => <span className="whitespace-nowrap font-semibold">{e.eventDate === null ? 'À fixer' : e.eventDate === todayIso() ? 'Aujourd’hui' : `${formatWeekdayShort(e.eventDate)}/${e.eventDate.slice(2, 4)}`}</span> },
    { header: 'Personnes', cell: (e) => e.guestCount ?? '—', numeric: true },
    { header: 'Lieu', cell: (e) => e.location ?? '—', secondary: true },
    { header: 'Statut', cell: (e) => <DossierStatus e={e} /> },
  ]
  const select = 'min-w-0 min-h-12 rounded-ui border-2 border-control bg-surface px-3 md:min-h-11'

  return (
    <div className="space-y-5">
      <PageHeader title="Dossiers">
        <Link to="/dossiers/nouveau" className={buttonClass('primary')}><FilePlus2 className="h-5 w-5" aria-hidden /> Nouvelle demande</Link>
      </PageHeader>
      <Tabs label="Dossiers" value={tab} onChange={setTab} tabs={[{ id: 'actifs', label: 'En cours', count: count(false) }, { id: 'archives', label: 'Archives', count: count(true) }]} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-[1fr_auto_auto]">
        <Search className="max-md:col-span-2" label="Client, date (JJ/MM/AAAA) ou référence" value={query} onChange={setQuery} />
        <select aria-label="Statut" className={select} value={status} onChange={(e) => setParams(e.target.value === 'tous' ? {} : { statut: e.target.value }, { replace: true })}>
          <option value="tous">Tous les statuts</option>
          <option value="a_relancer">Devis à relancer</option>
          {EVENT_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
        </select>
        <select aria-label="Ordre" className={select} value={order} onChange={(e) => setOrder(e.target.value as typeof order)}>
          <option value="jour">À partir d’aujourd’hui</option>
          <option value="asc">Date croissante</option>
          <option value="desc">Date décroissante</option>
        </select>
      </div>
      {events === null ? <p>Chargement…</p> : rows.length === 0 ? (
        <EmptyState title="Aucun dossier à afficher" text={events.length === 0 ? 'Enregistrez votre première demande client pour commencer.' : tab === 'archives' && !query ? 'Un dossier terminé s’archive depuis son écran.' : 'Essayez avec moins de mots, ou changez de statut.'} />
      ) : <Table caption="Liste des dossiers" columns={columns} rows={shown} rowKey={(e) => e.id} />}
      {more}
    </div>
  )
}
