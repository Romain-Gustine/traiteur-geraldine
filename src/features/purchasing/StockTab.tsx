import { useEffect, useState } from 'react'
import { ApiError } from '../../data/http'
import { listIngredients, saveIngredient, type IngredientRow } from '../../data/purchasing'
import { parseDecimal } from '../../domain/format'
import { Badge, Button, EmptyState, Search, Table, Tabs, matches, usePaged, useToast } from '../../ui'

const text = (n: number) => String(n).replace('.', ',')

// Stock des ingrédients (quantité et stock minimum) : sert au calcul des achats et au signalement « sous le minimum ».
export function StockTab() {
  const toast = useToast()
  const [rows, setRows] = useState<IngredientRow[] | null>(null)
  const [drafts, setDrafts] = useState<Record<string, { stock: string; min: string }>>({})
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<'tous' | 'bas'>('tous')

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
  const val = (i: IngredientRow) => drafts[i.id] ?? { stock: text(i.stock), min: text(i.minStock) }
  const list = (rows ?? []).filter((i) => (tab === 'tous' || i.belowMin) && matches(query, i.name, i.supplier))
  const { shown, more } = usePaged(list, 10, `${tab}${query}`)
  const field = (i: IngredientRow, key: 'stock' | 'min', label: string) => (
    <input aria-label={`${label} : ${i.name}`} inputMode="decimal" className="min-h-11 w-24 rounded-field border-2 border-control bg-surface px-3 text-right font-semibold tabular-nums" value={val(i)[key]} onChange={(e) => setDrafts((d) => ({ ...d, [i.id]: { ...val(i), [key]: e.target.value } }))} />
  )

  if (rows === null) return <p>Chargement…</p>
  return (
    <>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <Tabs label="Stock" value={tab} onChange={setTab} tabs={[{ id: 'tous', label: 'Tout le stock' }, { id: 'bas', label: 'Sous le minimum', count: rows.filter((r) => r.belowMin).length }]} />
        <Search className="lg:ml-auto lg:w-80" label="Ingrédient ou fournisseur" value={query} onChange={setQuery} />
      </div>
      {list.length === 0 ? <EmptyState title="Aucun ingrédient" /> : (
        <Table caption="Stock des ingrédients" rows={shown} rowKey={(i) => i.id} columns={[
          { header: 'Ingrédient', cell: (i) => <span><span className="font-semibold">{i.name}</span> ({i.unit}) {i.belowMin && <Badge tone="warn">Sous le minimum</Badge>}</span> },
          { header: 'Stock', cell: (i) => field(i, 'stock', 'Stock'), numeric: true },
          { header: 'Minimum', cell: (i) => field(i, 'min', 'Minimum'), numeric: true },
          { header: 'Fournisseur', cell: (i) => i.supplier ?? '—', secondary: true },
          { header: 'Action', className: 'md:w-40', cell: (i) => drafts[i.id] && <Button aria-label={`Enregistrer le stock de ${i.name}`} onClick={() => void save(i)}>Enregistrer</Button> },
        ]} />
      )}
      {more}
    </>
  )
}
