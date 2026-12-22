import { useEffect, useState } from 'react'
import { Clock3 } from 'lucide-react'
import { getKitchen, type KitchenDay } from '../../data/kitchen'
import { formatQuantity, formatTime, formatWeekdayShort } from '../../domain/format'
import type { Dish } from '../../domain/kitchen'
import { Alert, Card, EmptyState, PageHeader, Tabs, useToast } from '../../ui'

const unitOf = (d: Dish) => (d.unit === 'personne' || d.unit === 'pièce' ? '' : ` ${d.unit}`)

// 6.1 : « Plats à préparer ». Quoi, combien, prêt pour quand. Aucun événement, aucun lieu, aucun prix : tout est produit à la
// cuisine centrale, avant le départ. Même écran pour les cuisiniers et leurs responsables (qui voient aussi la capacité du jour).
export function KitchenPage() {
  const toast = useToast()
  const [days, setDays] = useState<KitchenDay[] | null>(null)
  const [today, setToday] = useState('')
  const [day, setDay] = useState('')
  useEffect(() => {
    getKitchen().then((k) => {
      setDays(k.days)
      setToday(k.today)
      setDay((d) => d || k.today)
    }).catch(() => {
      setDays([])
      toast.error('Impossible de charger les plats. Réessayez dans un instant.')
    })
  }, [toast])
  if (!days) return <p>Chargement…</p>
  const view = days.find((d) => d.day === day)

  return (
    <div className="space-y-5">
      <PageHeader title="Plats à préparer" />
      <Tabs label="Jour" value={day} onChange={setDay} tabs={days.map((d, i) => ({ id: d.day, label: d.day === today ? 'Aujourd’hui' : i === 1 ? 'Demain' : formatWeekdayShort(d.day), count: d.dishes.length, tone: d.capacity && !d.capacity.ok ? ('warn' as const) : undefined }))} />
      {view?.shift && <p className="flex items-center gap-2 text-lg font-semibold"><Clock3 className="h-6 w-6" aria-hidden /> Vous travaillez de {formatTime(view.shift.start)} à {formatTime(view.shift.end)}</p>}
      {view?.capacity && !view.capacity.ok && <Alert tone="warn" title={view.capacity.message ?? ''} />}
      {!view || view.dishes.length === 0 ? <EmptyState title="Aucun plat à préparer ce jour" /> : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {view.dishes.map((d) => (
            <li key={d.productId}>
              <Card className="h-full">
                <div className="flex items-start justify-between gap-4">
                  <h2 className="text-xl">{d.name}</h2>
                  <p className="shrink-0 text-3xl font-semibold leading-none tabular-nums">{formatQuantity(d.total)}<span className="text-base">{unitOf(d)}</span></p>
                </div>
                <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
                  {d.slots.map((s) => <li key={s.time ?? ''}>Prêt à <strong className="tabular-nums">{formatTime(s.time)}</strong>{d.slots.length > 1 && ` : ${formatQuantity(s.quantity)}`}</li>)}
                </ul>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
