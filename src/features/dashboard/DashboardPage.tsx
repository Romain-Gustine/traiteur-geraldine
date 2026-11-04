import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, ChevronLeft, ChevronRight, CircleAlert, CircleDot, MapPin, XCircle } from 'lucide-react'
import { getDashboard, type Dashboard, type DashboardEvent } from '../../data/dashboard'
import { formatDate, formatTime, formatWeekdayShort, todayIso } from '../../domain/format'
import type { Indicator, IndicatorLevel } from '../../domain/indicators'
import { Button, Card, StatusBadge, useToast } from '../../ui'

const TONE: Record<IndicatorLevel, { cls: string; Icon: typeof CheckCircle2 }> = {
  vert: { cls: 'bg-ok-bg text-ok', Icon: CheckCircle2 },
  orange: { cls: 'bg-warn-bg text-warn', Icon: CircleAlert },
  rouge: { cls: 'bg-danger-bg text-danger', Icon: XCircle },
  a_completer: { cls: 'bg-info-bg text-info', Icon: CircleDot },
  neutre: { cls: 'bg-info-bg text-info', Icon: CircleDot },
}

// Indicateur avec libellé en toutes lettres (jamais la couleur seule) et, pour tout orange ou rouge, la raison en clair.
function IndicatorChip({ name, ind }: { name: string; ind: Indicator }) {
  const { cls, Icon } = TONE[ind.level]
  return (
    <div className="min-w-0 space-y-1">
      <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium ${cls}`}>
        <Icon className="h-4 w-4 shrink-0" aria-hidden />
        {name} : {ind.text}
      </span>
      {ind.reason && <p className={`text-sm ${ind.level === 'rouge' ? 'text-danger' : ind.level === 'orange' ? 'text-warn' : 'text-muted'}`}>{ind.reason}</p>}
    </div>
  )
}

function Kpi({ value, label, to }: { value: string; label: string; to?: string }) {
  const inner = (
    <>
      <p className="font-display text-4xl font-semibold leading-none">{value}</p>
      <p className="mt-2 text-sm text-muted">{label}</p>
    </>
  )
  return to ? (
    <Link to={to} className="block rounded-ui border border-line bg-surface p-4 shadow-soft hover:bg-accent-soft">{inner}</Link>
  ) : (
    <div className="rounded-ui border border-line bg-surface p-4 shadow-soft">{inner}</div>
  )
}

function EventRow({ e }: { e: DashboardEvent }) {
  return (
    <li className="space-y-3 border-b border-line py-4 last:border-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-muted">{formatTime(e.startTime)}–{formatTime(e.endTime)} · {e.guestCount} personnes · {e.reference}</p>
          <h3 className="text-xl">{e.title}</h3>
          <p className="flex items-start gap-1.5 text-muted"><MapPin className="mt-1 h-4 w-4 shrink-0" aria-hidden /> {e.location}</p>
        </div>
        <div className="flex items-center gap-3">
          <StatusBadge status={e.status} />
          <Link to={`/dossiers/${e.id}`} className="inline-flex min-h-11 items-center rounded-ui border border-line bg-surface px-4 font-medium text-accent hover:bg-accent-soft">Fiche complète</Link>
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <IndicatorChip name="Personnel" ind={e.indicators.personnel} />
        <IndicatorChip name="Véhicules" ind={e.indicators.vehicules} />
        <IndicatorChip name="Stock" ind={e.indicators.stock} />
      </div>
    </li>
  )
}

// US10 : tableau de bord du CEO — la semaine (lundi → dimanche), des KPI, et pour chaque événement trois indicateurs
// (personnel, véhicules, stock). Les règles de couleur sont dans src/domain/indicators.ts.
export function DashboardPage() {
  const toast = useToast()
  const [week, setWeek] = useState<string | undefined>(undefined)
  const [data, setData] = useState<Dashboard | null>(null)

  useEffect(() => {
    setData(null)
    getDashboard(week).then(setData).catch(() => toast.error('Impossible de charger le tableau de bord. Réessayez dans un instant.'))
  }, [week, toast])

  const today = todayIso()
  return (
    <div className="space-y-6">
      <h1 className="text-4xl">Tableau de bord</h1>
      <div className="flex flex-wrap items-center gap-3">
        <Button icon={<ChevronLeft className="h-5 w-5" aria-hidden />} disabled={!data} onClick={() => data && setWeek(data.previousWeek)}>Semaine précédente</Button>
        <p className="font-medium">{data ? `Du ${formatDate(data.weekStart)} au ${formatDate(data.weekEnd)}` : '…'}</p>
        <Button disabled={!data} onClick={() => data && setWeek(data.nextWeek)}>Semaine suivante <ChevronRight className="h-5 w-5" aria-hidden /></Button>
        <Button variant="ghost" onClick={() => setWeek(undefined)}>Cette semaine</Button>
      </div>

      {!data ? (
        <p className="text-muted">Chargement…</p>
      ) : (
        <>
          <section aria-label="Indicateurs clés" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Kpi value={String(data.kpis.events)} label="Événements cette semaine" />
            <Kpi value={String(data.kpis.guests)} label="Couverts au total" />
            <Kpi value={data.kpis.staffedPct === null ? '—' : `${data.kpis.staffedPct} %`} label="Événements entièrement staffés" />
            <Kpi value={String(data.kpis.quotesPending)} label="Devis en attente" to="/dossiers" />
            <Kpi value={`${data.kpis.overridesPending} · ${data.kpis.changesPending}`} label="Dérogations · modifications en attente" to="/modifications" />
            <Kpi value={String(data.kpis.toInvoice)} label="Dossiers à facturer" to="/a-facturer" />
          </section>

          {data.days.map((d) => (
            <Card key={d.date} title={`${formatWeekdayShort(d.date)}${d.date === today ? ' — aujourd’hui' : ''}`}>
              {d.events.length === 0 ? <p className="text-muted">Aucun événement.</p> : <ul>{d.events.map((e) => <EventRow key={e.id} e={e} />)}</ul>}
            </Card>
          ))}
        </>
      )}
    </div>
  )
}
