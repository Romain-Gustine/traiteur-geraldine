import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { getRevenue, type Revenue, type RevenueDay } from '../../data/revenue'
import { formatDate, formatDayMonth, formatEuro, formatWeekdayShort } from '../../domain/format'
import { Button, Card, Disclosure, PageHeader, Table, useToast } from '../../ui'
import { DashboardTabs } from '../dashboard/DashboardTabs'

const euros = (n: number) => new Intl.NumberFormat('fr-BE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n)
// Échelle ronde : 1, 2, 2,5 ou 5 fois une puissance de 10, en 4 graduations au plus.
function scale(max: number): number[] {
  if (max <= 0) return [0, 1000]
  const pow = 10 ** Math.floor(Math.log10(max / 3))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => max / s <= 4)!
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step)
}

// 5 : chiffre d'affaires par jour d'événement. Une seule série : une couleur, un axe, le détail au survol ou au toucher.
function Chart({ data }: { data: Revenue }) {
  const [active, setActive] = useState<number | null>(null)
  const ticks = scale(Math.max(...data.days.map((d) => d.amount)))
  const top = ticks[ticks.length - 1]
  const shown = active === null ? null : data.days[active]
  return (
    <div>
      <div className="relative ml-16 h-64 md:h-72" onMouseLeave={() => setActive(null)}>
        {ticks.map((t) => (
          <div key={t} className="absolute inset-x-0 border-t border-line/60" style={{ bottom: `${(t / top) * 100}%` }}>
            <span className="absolute -left-16 w-14 -translate-y-1/2 text-right text-sm tabular-nums">{euros(t)}</span>
          </div>
        ))}
        <ol className="absolute inset-0 flex items-stretch" aria-label="Chiffre d’affaires par jour">
          {data.days.map((d, i) => {
            const now = d.date === data.today
            return (
              <li key={d.date} className="flex-1">
                <button
                  type="button"
                  aria-label={`${formatWeekdayShort(d.date)} : ${formatEuro(d.amount)}, ${d.events} événement${d.events > 1 ? 's' : ''}`}
                  onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)} onClick={() => setActive(i)}
                  className={`flex h-full w-full items-end justify-center px-px ${active === i ? 'bg-accent-soft' : ''}`}
                >
                  {d.amount > 0 && <span className="block w-full max-w-6 rounded-t-[4px]" style={{ height: `${(d.amount / top) * 100}%`, background: now ? 'var(--c-chart-now)' : 'var(--c-chart)' }} />}
                </button>
              </li>
            )
          })}
        </ol>
        {shown && active !== null && (
          <div role="status" className="pointer-events-none absolute top-0 z-10 w-52 -translate-x-1/2 rounded-ui border-2 border-control bg-surface px-3 py-2 shadow-lg" style={{ left: `clamp(3rem, ${((active + 0.5) / data.days.length) * 100}%, calc(100% - 6.5rem))` }}>
            <p className="font-semibold">{formatEuro(shown.amount)}</p>
            <p className="text-sm">{formatWeekdayShort(shown.date)} · {shown.events} événement{shown.events > 1 ? 's' : ''}</p>
          </div>
        )}
      </div>
      <div className="ml-16 mt-2 flex" aria-hidden>
        {[0, 7, 14, 21].map((i) => <span key={i} className="w-1/4 border-l-2 border-line pl-1 text-sm">{formatDayMonth(data.days[i].date)}</span>)}
      </div>
      <p className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <span className="inline-flex items-center gap-2"><span className="h-4 w-4 rounded-[4px]" style={{ background: 'var(--c-chart)' }} aria-hidden /> Un jour</span>
        {data.days.some((d) => d.date === data.today) && <span className="inline-flex items-center gap-2"><span className="h-4 w-4 rounded-[4px]" style={{ background: 'var(--c-chart-now)' }} aria-hidden /> Aujourd’hui</span>}
      </p>
    </div>
  )
}

const sum = (days: RevenueDay[]) => days.reduce((s, d) => s + d.amount, 0)

export function RevenuePage() {
  const toast = useToast()
  const [from, setFrom] = useState<string | undefined>(undefined)
  const [data, setData] = useState<Revenue | null>(null)
  useEffect(() => {
    getRevenue(from).then(setData).catch(() => toast.error('Impossible de charger le chiffre d’affaires.'))
  }, [from, toast])

  return (
    <div className="space-y-5">
      <PageHeader title="Tableau de bord" />
      <DashboardTabs value="chiffre" />
      {!data ? <p>Chargement…</p> : (
        <Card>
          <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2>Chiffre d’affaires par jour</h2>
              <p className="mt-1 text-4xl font-semibold">{euros(sum(data.days))}</p>
              <p>du {formatDate(data.from)} au {formatDate(data.to)}, hors TVA, commandes confirmées</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button aria-label="4 semaines précédentes" icon={<ChevronLeft className="h-5 w-5" aria-hidden />} onClick={() => setFrom(data.previous)}>Avant</Button>
              <Button onClick={() => setFrom(undefined)}>Aujourd’hui</Button>
              <Button aria-label="4 semaines suivantes" onClick={() => setFrom(data.next)}>Après <ChevronRight className="h-5 w-5" aria-hidden /></Button>
            </div>
          </div>
          <Chart data={data} />
          <Disclosure summary="Voir les chiffres en tableau" className="mt-5">
            <Table caption="Chiffre d’affaires par jour" rows={data.days.filter((d) => d.events > 0)} rowKey={(d) => d.date} columns={[
              { header: 'Jour', cell: (d) => formatWeekdayShort(d.date) },
              { header: 'Événements', cell: (d) => d.events, numeric: true },
              { header: 'Montant hors TVA', cell: (d) => formatEuro(d.amount), numeric: true },
            ]} />
          </Disclosure>
        </Card>
      )}
    </div>
  )
}
