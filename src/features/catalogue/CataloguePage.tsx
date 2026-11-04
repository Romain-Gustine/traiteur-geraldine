import { useCallback, useEffect, useState } from 'react'
import { Save } from 'lucide-react'
import { ApiError } from '../../data/http'
import { listPriceHistory, listPricing, updatePricing, type PriceHistoryEntry, type PricedProduct } from '../../data/pricing'
import { formatDateTime, formatEuro, parseDecimal } from '../../domain/format'
import { checkPriceRange } from '../../domain/pricing'
import { Button, Card, Input, useToast } from '../../ui'

const comma = (n: number) => String(n).replace('.', ',')
const FIELD_LABELS: Record<string, string> = { sale_price: 'Prix de vente', min_price: 'Prix minimum' }

// US4B-1 : « Catalogue et prix » (admin_ceo et responsable_cuisine). Prix de vente et prix minimum par produit, avec historique.
export function CataloguePage() {
  const toast = useToast()
  const [products, setProducts] = useState<PricedProduct[] | null>(null)
  const [history, setHistory] = useState<PriceHistoryEntry[]>([])
  const [drafts, setDrafts] = useState<Record<string, { sale: string; min: string }>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [savingId, setSavingId] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try {
      const [p, h] = await Promise.all([listPricing(), listPriceHistory()])
      setProducts(p)
      setHistory(h)
    } catch {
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

  if (!products) return <p className="text-muted">Chargement…</p>
  const categories = [...new Set(products.map((p) => p.category))]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl">Catalogue et prix</h1>
        <p className="mt-2 text-muted">Prix de vente proposé et prix minimum par produit. Une ligne de devis sous le prix minimum bloque la validation de la commande, sauf dérogation du CEO.</p>
      </div>

      {categories.map((cat) => (
        <Card key={cat} title={cat}>
          <ul className="divide-y divide-line">
            {products.filter((p) => p.category === cat).map((p) => (
              <li key={p.id} className="grid gap-3 py-4 md:grid-cols-[1fr_9rem_9rem_auto] md:items-end">
                <p className="font-medium">{p.name} <span className="font-normal text-muted">(par {p.unit})</span></p>
                <Input label="Prix de vente (€)" inputMode="decimal" value={field(p).sale} onChange={(e) => edit(p, 'sale', e.target.value)} />
                <Input label="Prix minimum (€)" inputMode="decimal" value={field(p).min} onChange={(e) => edit(p, 'min', e.target.value)} />
                <Button icon={<Save className="h-5 w-5" aria-hidden />} loading={savingId === p.id} disabled={!dirty(p)} onClick={() => save(p)} aria-label={`Enregistrer les prix de ${p.name}`}>
                  Enregistrer
                </Button>
                {errors[p.id] && <p role="alert" className="text-danger md:col-span-4">{errors[p.id]}</p>}
              </li>
            ))}
          </ul>
        </Card>
      ))}

      <Card title="Historique des prix">
        {history.length === 0 ? (
          <p className="text-muted">Aucun changement de prix enregistré pour l’instant.</p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {history.map((h) => (
              <li key={h.id} className="py-2">
                <span className="text-muted">{formatDateTime(h.changedAt)}{h.changedBy ? ` · ${h.changedBy}` : ''}</span> — <span className="font-medium">{h.product}</span> · {FIELD_LABELS[h.field] ?? h.field} : {h.oldValue !== null ? formatEuro(Number(h.oldValue)) : '(vide)'} → {h.newValue !== null ? formatEuro(Number(h.newValue)) : '(vide)'}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
