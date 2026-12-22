import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../../data/http'
import { listPriceHistory, listPricing, updatePricing, type PriceHistoryEntry, type PricedProduct } from '../../data/pricing'
import { formatDateTime, formatEuro, parseDecimal } from '../../domain/format'
import { checkPriceRange } from '../../domain/pricing'
import { Button, EmptyState, PageHeader, Search, Table, Tabs, matches, usePaged, useToast } from '../../ui'

const comma = (n: number) => n.toFixed(2).replace('.', ',')
const FIELD_LABELS: Record<string, string> = { sale_price: 'Prix de vente', min_price: 'Prix minimum' }

// US4B-1 : « Catalogue et prix » (CEO et responsable cuisine). Une catégorie à la fois ; l'historique des prix a son onglet.
export function CataloguePage() {
  const toast = useToast()
  const [products, setProducts] = useState<PricedProduct[] | null>(null)
  const [history, setHistory] = useState<PriceHistoryEntry[]>([])
  const [drafts, setDrafts] = useState<Record<string, { sale: string; min: string }>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [savingId, setSavingId] = useState<string | null>(null)
  const [tab, setTab] = useState<'prix' | 'historique'>('prix')
  const [category, setCategory] = useState('toutes')
  const [query, setQuery] = useState('')

  const reload = useCallback(async () => {
    try {
      const [p, h] = await Promise.all([listPricing(), listPriceHistory()])
      setProducts(p)
      setHistory(h)
    } catch {
      setProducts((p) => p ?? [])
      toast.error('Impossible de charger le catalogue. Réessayez.')
    }
  }, [toast])
  useEffect(() => { void reload() }, [reload])

  const field = (p: PricedProduct) => drafts[p.id] ?? { sale: comma(p.salePrice), min: comma(p.minPrice) }
  const edit = (p: PricedProduct, key: 'sale' | 'min', value: string) => setDrafts((d) => ({ ...d, [p.id]: { ...field(p), [key]: value } }))
  const dirty = (p: PricedProduct) => parseDecimal(field(p).sale) !== p.salePrice || parseDecimal(field(p).min) !== p.minPrice

  const save = async (p: PricedProduct) => {
    const sale = parseDecimal(field(p).sale)
    const min = parseDecimal(field(p).min)
    const check = checkPriceRange(sale, min) // même règle que le serveur : message immédiat
    if (!check.ok) return setErrors((e) => ({ ...e, [p.id]: check.reason }))
    setSavingId(p.id)
    try {
      await updatePricing(p.id, sale, min)
      setErrors(({ [p.id]: _, ...rest }) => rest)
      setDrafts(({ [p.id]: _, ...rest }) => rest)
      toast.success(`Les prix de « ${p.name} » ont été enregistrés.`)
      await reload()
    } catch (e) {
      setErrors((x) => ({ ...x, [p.id]: e instanceof ApiError ? e.message : 'L’enregistrement a échoué. Réessayez.' }))
    } finally {
      setSavingId(null)
    }
  }
  const list = (products ?? []).filter((p) => (category === 'toutes' || p.category === category) && matches(query, p.name, p.category))
  const a = usePaged(list, 10, `${category}${query}`)
  const b = usePaged(history, 15)
  const input = (p: PricedProduct, key: 'sale' | 'min', label: string) => (
    <input aria-label={`${label} de ${p.name} (€)`} inputMode="decimal" aria-invalid={Boolean(errors[p.id])} className={`min-h-11 w-24 rounded-field border-2 bg-surface px-3 text-right font-semibold tabular-nums ${errors[p.id] ? 'border-danger-line' : 'border-control'}`} value={field(p)[key]} onChange={(e) => edit(p, key, e.target.value)} />
  )

  if (!products) return <p>Chargement…</p>
  return (
    <div className="space-y-5">
      <PageHeader title="Catalogue et prix" text="Un changement de prix ne touche que les futurs devis. Sous le minimum, une ligne demande l’accord du CEO." />
      <Tabs label="Catalogue" value={tab} onChange={setTab} tabs={[{ id: 'prix', label: 'Prix', count: products.length }, { id: 'historique', label: 'Historique des prix' }]} />
      {tab === 'prix' ? (
        <>
          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <Search label="Chercher un produit" value={query} onChange={setQuery} />
            <select aria-label="Catégorie" className="min-h-12 rounded-field border-2 border-control bg-surface px-3" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="toutes">Toutes les catégories</option>
              {[...new Set(products.map((p) => p.category))].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          {list.length === 0 ? <EmptyState title="Aucun produit trouvé" /> : (
            <Table caption="Prix des produits" rows={a.shown} rowKey={(p) => p.id} columns={[
              { header: 'Produit', cell: (p) => <span><span className="font-semibold">{p.name}</span> <span className="text-sm">par {p.unit}</span>{errors[p.id] && <span role="alert" className="block font-semibold text-danger">{errors[p.id]}</span>}</span> },
              { header: 'Catégorie', cell: (p) => p.category, secondary: true },
              { header: 'Vente (€)', cell: (p) => input(p, 'sale', 'Prix de vente'), numeric: true },
              { header: 'Minimum (€)', cell: (p) => input(p, 'min', 'Prix minimum'), numeric: true },
              { header: 'Action', className: 'md:w-40', cell: (p) => dirty(p) && <Button loading={savingId === p.id} onClick={() => void save(p)} aria-label={`Enregistrer les prix de ${p.name}`}>Enregistrer</Button> },
            ]} />
          )}
          {a.more}
        </>
      ) : history.length === 0 ? <EmptyState title="Aucun changement de prix" text="Chaque changement est gardé ici, avec sa date et son auteur." /> : (
        <>
          <Table caption="Historique des prix" rows={b.shown} rowKey={(h) => String(h.id)} columns={[
            { header: 'Produit', cell: (h) => <span className="font-semibold">{h.product}</span> },
            { header: 'Prix', cell: (h) => FIELD_LABELS[h.field] ?? h.field },
            { header: 'Avant', cell: (h) => (h.oldValue !== null ? formatEuro(Number(h.oldValue)) : '—'), numeric: true },
            { header: 'Après', cell: (h) => <strong>{h.newValue !== null ? formatEuro(Number(h.newValue)) : '—'}</strong>, numeric: true },
            { header: 'Quand', cell: (h) => formatDateTime(h.changedAt) },
            { header: 'Qui', cell: (h) => h.changedBy ?? '—' },
          ]} />
          {b.more}
        </>
      )}
    </div>
  )
}
