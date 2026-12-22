import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Truck } from 'lucide-react'
import { getMaterial, type MaterialPlan } from '../../data/ops'
import { formatQuantity, formatTime, formatWeekdayShort } from '../../domain/format'
import type { MaterialLine } from '../../domain/material'
import { Alert, Badge, EmptyState, PageHeader, Table, Tabs, buttonClass, useToast } from '../../ui'

// 6.8 : le matériel comme la nourriture : ce qu'il faut préparer, jour par jour, et ce qui manque en stock.
export function MaterialPage() {
  const toast = useToast()
  const [plan, setPlan] = useState<MaterialPlan | null>(null)
  const [day, setDay] = useState('')
  useEffect(() => {
    getMaterial().then((p) => {
      setPlan(p)
      setDay((p.days.find((d) => d.items.length > 0) ?? p.days[0]).day)
    }).catch(() => toast.error('Impossible de charger le matériel. Réessayez dans un instant.'))
  }, [toast])
  if (!plan) return <p>Chargement…</p>

  const days = plan.days.filter((d) => d.items.length > 0)
  const items = days.find((d) => d.day === day)?.items ?? []
  const short = items.filter((i) => i.missing > 0)
  return (
    <div className="space-y-5">
      <PageHeader title="Matériel à préparer"><Link to="/departs" className={buttonClass('secondary')}><Truck className="h-5 w-5" aria-hidden /> Départs du jour</Link></PageHeader>
      {days.length === 0 ? <EmptyState title="Aucun matériel à préparer" text="Les besoins des commandes des 14 prochains jours apparaissent ici." /> : (
        <>
          <Tabs label="Jour" value={day} onChange={setDay} tabs={days.map((d) => ({ id: d.day, label: d.day === plan.today ? 'Aujourd’hui' : formatWeekdayShort(d.day), tone: d.items.some((i) => i.missing > 0) ? ('danger' as const) : undefined }))} />
          {short.length > 0 && <Alert tone="danger" title={`Il manque : ${short.map((i) => `${formatQuantity(i.missing)} ${i.name.toLowerCase()}`).join(', ')}`} />}
          <Table<MaterialLine> caption="Matériel à préparer" rows={items} rowKey={(i) => i.itemId} columns={[
            { header: 'Article', cell: (i) => <span className="font-semibold">{i.name}</span> },
            { header: 'À préparer', cell: (i) => <strong className="text-lg">{formatQuantity(i.required)}</strong>, numeric: true },
            { header: 'En stock', cell: (i) => formatQuantity(i.stock), numeric: true },
            { header: 'Pour', cell: (i) => <ul>{i.events.map((e) => <li key={e.eventId}>{formatTime(e.departure)}, {e.title} : {formatQuantity(e.quantity)}</li>)}</ul>, secondary: true },
            { header: 'Disponibilité', cell: (i) => <Badge tone={i.missing > 0 ? 'danger' : 'ok'}>{i.missing > 0 ? `Il manque ${formatQuantity(i.missing)}` : 'Suffisant'}</Badge> },
          ]} />
        </>
      )}
    </div>
  )
}
