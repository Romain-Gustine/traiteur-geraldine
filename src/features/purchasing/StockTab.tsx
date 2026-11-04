import { useEffect, useState } from 'react'
import { ApiError } from '../../data/http'
import { listIngredients, saveIngredient, type IngredientRow } from '../../data/purchasing'
import { parseDecimal } from '../../domain/format'
import { Badge, Button, Card, Input, useToast } from '../../ui'

// Stock des ingrédients (quantité et stock minimum) : sert au calcul des achats et au signalement « sous le minimum ».
export function StockTab() {
  const toast = useToast()
  const [rows, setRows] = useState<IngredientRow[] | null>(null)
  const [drafts, setDrafts] = useState<Record<string, { stock: string; min: string }>>({})

  const load = () => listIngredients().then((r) => { setRows(r); setDrafts({}) }).catch(() => setRows([]))
  useEffect(() => {
    void load()
  }, [])

  const save = async (i: IngredientRow) => {
    const d = drafts[i.id]
    if (!d) return
    const stock = parseDecimal(d.stock)
    const min = parseDecimal(d.min)
    if (!(stock >= 0) || !(min >= 0)) return toast.error('Indiquez un stock et un minimum de 0 ou plus.')
    try {
      await saveIngredient(i.id, stock, min)
      toast.success(`Le stock de « ${i.name} » est enregistré.`)
      await load()
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Le stock n’a pas pu être enregistré.')
    }
  }
  const val = (i: IngredientRow) => drafts[i.id] ?? { stock: String(i.stock).replace('.', ','), min: String(i.minStock).replace('.', ',') }

  return (
    <Card title="Stock des ingrédients">
      {rows === null ? <p className="text-muted">Chargement…</p> : (
        <ul className="divide-y divide-line">
          {rows.map((i) => (
            <li key={i.id} className="grid gap-3 py-3 md:grid-cols-[1fr_8rem_8rem_auto] md:items-end">
              <p className="font-medium">{i.name} <span className="text-sm font-normal text-muted">({i.unit}{i.supplier ? ` · ${i.supplier}` : ''})</span> {i.belowMin && <Badge tone="warn">Sous le minimum</Badge>}</p>
              <Input label="Stock" inputMode="decimal" value={val(i).stock} onChange={(e) => setDrafts((d) => ({ ...d, [i.id]: { ...val(i), stock: e.target.value } }))} />
              <Input label="Minimum" inputMode="decimal" value={val(i).min} onChange={(e) => setDrafts((d) => ({ ...d, [i.id]: { ...val(i), min: e.target.value } }))} />
              <Button disabled={!drafts[i.id]} onClick={() => save(i)}>Enregistrer</Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
