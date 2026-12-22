import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { getDashboard, type Dashboard, type DashboardEvent } from '../../data/dashboard'
import { formatDate, formatDayMonth, formatTime, formatWeekdayShort } from '../../domain/format'
import type { Indicator } from '../../domain/indicators'
import { Badge, Button, Card, EmptyState, PageHeader, StatusBadge, TONES, usePaged, useToast, type Tone } from '../../ui'
import { DashboardTabs } from './DashboardTabs'

const NAMES = { personnel: 'Personnel', vehicules: 'Véhicules', stock: 'Stock' } as const
type Problem = { name: string; ind: Indicator; tone: Tone }
const problems = (e: DashboardEvent): Problem[] =>
  (Object.keys(NAMES) as (keyof typeof NAMES)[]).map((k) => ({ name: NAMES[k], ind: e.indicators[k], tone: (e.indicators[k].level === 'rouge' ? 'danger' : 'warn') as Tone })).filter((p) => p.ind.level === 'rouge' || p.ind.level === 'orange')
const worst = (list: readonly Problem[]): Tone | undefined => (list.some((p) => p.tone === 'danger') ? 'danger' : list.length > 0 ? 'warn' : undefined)
// « Incomplet le jour J — Serveurs : 3 / 5 » → la partie utile seulement.
const short = (i: Indicator) => i.reason?.split(' — ').pop() ?? i.text

function Kpi({ value, label, to }: { value: string; label: string; to?: string }) {
  const inner = (
    <>
      <p className="text-4xl font-semibold leading-none tabular-nums">{value}</p>
      <p className="mt-2 font-semibold leading-tight">{label}</p>
    </>
  )
  const cls = 'block rounded-ui border border-line bg-surface p-4 shadow-soft'
  return to ? <Link to={to} className={`${cls} hover:bg-accent-soft`}>{inner}</Link> : <div className={cls}>{inner}</div>
}

type Todo = { key: string; tone: Tone; title: string; text: string; to: string }

// US10 : tableau de bord du CEO. D'abord ce qui demande une action (rouge et orange), puis quatre chiffres, puis UN jour de la semaine.
export function DashboardPage() {
  const toast = useToast()
  const [week, setWeek] = useState<string | undefined>(undefined)
  const [data, setData] = useState<Dashboard | null>(null)
  const [day, setDay] = useState<string | null>(null)

  useEffect(() => {
    getDashboard(week).then((d) => {
      setData(d)
      setDay(d.today >= d.weekStart && d.today <= d.weekEnd ? d.today : (d.days.find((x) => x.events.length > 0)?.date ?? d.weekStart))
    }).catch(() => toast.error('Impossible de charger le tableau de bord. Réessayez dans un instant.'))
  }, [week, toast])

  const k = data?.kpis
  const n = (count: number, one: string, many: string) => (count > 1 ? `${count} ${many}` : `1 ${one}`)
  const todo: Todo[] = !data || !k ? [] : [
    ...data.urgent.map((e): Todo => {
      const list = problems(e)
      return { key: e.id, tone: worst(list)!, title: e.title, text: `${e.eventDate === data.today ? 'Aujourd’hui' : formatWeekdayShort(e.eventDate)} · ${[list.some((p) => p.name !== 'Stock') && e.missing ? `il manque ${e.missing}` : '', ...e.shortages].filter(Boolean).join(' · ')}`, to: list.some((p) => p.name === 'Stock') && list.length === 1 ? `/dossiers/${e.id}` : `/affectations/${e.id}` }
    }),
    ...(k.changesPending ? [{ key: 'm', tone: 'warn' as const, title: n(k.changesPending, 'demande de modification', 'demandes de modification'), text: 'Accepter ou refuser', to: '/modifications' }] : []),
    ...(k.overridesPending ? [{ key: 'd', tone: 'warn' as const, title: n(k.overridesPending, 'dérogation de prix demandée', 'dérogations de prix demandées'), text: 'À décider dans le dossier', to: '/dossiers?statut=devis' }] : []),
    ...(k.followUps ? [{ key: 'r', tone: 'warn' as const, title: n(k.followUps, 'devis à relancer', 'devis à relancer'), text: 'Le client n’a pas encore répondu', to: '/dossiers?statut=a_relancer' }] : []),
  ].sort((a, b) => Number(b.tone === 'danger') - Number(a.tone === 'danger'))
  const { shown, more } = usePaged(todo, 4)
  const events = data?.days.find((d) => d.date === day)?.events ?? []

  return (
    <div className="space-y-5">
      <PageHeader title="Tableau de bord" />
      <DashboardTabs value="semaine" />
      {!data || !k ? <p>Chargement…</p> : (
        <>
          <section aria-labelledby="a-traiter" className="space-y-3">
            <h2 id="a-traiter">À traiter{todo.length > 0 && ` (${todo.length})`}</h2>
            {todo.length === 0 ? <Card tone="ok"><p className="font-semibold">Rien à traiter : tout est sous contrôle.</p></Card> : (
              <ul className="grid gap-3 lg:grid-cols-2">
                {shown.map((t) => {
                  const { Icon, text } = TONES[t.tone]
                  return (
                    <li key={t.key}>
                      <Link to={t.to} className="block h-full rounded-ui">
                        <Card tone={t.tone} className="flex h-full items-center gap-3 hover:bg-accent-soft">
                          <Icon className={`h-7 w-7 shrink-0 ${text}`} aria-hidden />
                          <span className="min-w-0 flex-1"><span className="block text-lg font-semibold leading-tight">{t.title}</span><span className="block">{t.text}</span></span>
                          <ChevronRight className="h-6 w-6 shrink-0" aria-hidden />
                        </Card>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
            {more}
          </section>

          <section aria-label="Indicateurs clés" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi value={String(k.events)} label="Événements cette semaine" />
            <Kpi value={String(k.guests)} label="Couverts cette semaine" />
            <Kpi value={String(k.quotesPending)} label="Devis en attente" to="/dossiers?statut=devis" />
            <Kpi value={String(k.toInvoice)} label="Dossiers à facturer" to="/a-facturer" />
          </section>

          <Card>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2>Semaine du {formatDate(data.weekStart)}</h2>
              <div className="flex gap-2">
                <Button aria-label="Semaine précédente" onClick={() => setWeek(data.previousWeek)}><ChevronLeft className="h-5 w-5" aria-hidden /></Button>
                <Button onClick={() => setWeek(undefined)}>Cette semaine</Button>
                <Button aria-label="Semaine suivante" onClick={() => setWeek(data.nextWeek)}><ChevronRight className="h-5 w-5" aria-hidden /></Button>
              </div>
            </div>
            <div role="tablist" aria-label="Jour" className="grid grid-cols-7 gap-1 rounded-ui border border-line bg-tint p-1">
              {data.days.map((d) => {
                const tone = worst(d.events.flatMap(problems))
                const Icon = tone && TONES[tone].Icon
                const on = d.date === day
                return (
                  <button key={d.date} type="button" role="tab" aria-selected={on} onClick={() => setDay(d.date)}
                    aria-label={`${formatWeekdayShort(d.date)}${d.date === data.today ? ', aujourd’hui' : ''} : ${d.events.length} événement${d.events.length > 1 ? 's' : ''}${tone ? ', problème à traiter' : ''}`}
                    className={`flex min-h-16 flex-col items-center justify-center rounded-[6px] px-0.5 py-1 leading-tight ${on ? 'bg-accent text-accent-contrast' : 'hover:bg-surface'}`}>
                    <span className={`text-sm font-semibold ${d.date === data.today ? 'underline decoration-2 underline-offset-4' : ''}`}>{formatWeekdayShort(d.date).split(' ')[0]}<span className="max-md:hidden"> {formatDayMonth(d.date)}</span></span>
                    <span className="inline-flex items-center gap-1 text-xl font-bold">{d.events.length || '–'}{Icon && <Icon className="h-5 w-5" aria-hidden />}</span>
                  </button>
                )
              })}
            </div>
            <h3 className="mt-4">{day && `${day === data.today ? 'Aujourd’hui, ' : ''}${formatWeekdayShort(day)}`}</h3>
            {events.length === 0 ? <div className="mt-3"><EmptyState title="Aucun événement ce jour" /></div> : (
              <ul className="mt-1 divide-y divide-line">
                {events.map((e) => {
                  const list = problems(e)
                  const running = e.status === 'commande' || e.status === 'en_cours'
                  const todoLater = running && Object.values(e.indicators).some((i) => i.level === 'a_completer')
                  return (
                    <li key={e.id}>
                      <Link to={`/dossiers/${e.id}`} className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 py-2 hover:bg-accent-soft">
                        <span className="w-14 text-lg font-semibold tabular-nums">{formatTime(e.startTime)}</span>
                        <span className="min-w-48 flex-1"><span className="font-semibold">{e.title}</span> · {e.guestCount} personnes</span>
                        {list.length > 0 ? list.map((p) => <Badge key={p.name} tone={p.tone}>{`${p.name} : ${short(p.ind).replace(/^.*: (\d+ \/ \d+)$/, '$1')}`}</Badge>)
                          : !running ? <StatusBadge status={e.status} />
                          : todoLater ? <Badge tone="info">Équipe à affecter</Badge>
                          : e.preparing ? <Badge tone="info">En préparation</Badge>
                          : <Badge tone="ok">Tout est prêt</Badge>}
                        <span className="sr-only">{e.reference}</span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
            {k.staffedPct !== null && <p className="mt-3 border-t border-line pt-3">Cette semaine, <strong>{k.staffedPct} %</strong> des commandes ont une équipe complète.</p>}
          </Card>
        </>
      )}
    </div>
  )
}
