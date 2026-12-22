import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { listProducts, type Product } from '../../data/products'
import { addQuoteLine, type QuoteLine } from '../../data/quoteLines'
import { formatEuro, formatQuantity, parseDecimal } from '../../domain/format'
import { Button, Card, ConfirmModal, EmptyState, Input, Select, useToast } from '../../ui'
import type { QuoteLinesApi } from './useQuoteLines'

// Section « Menu » : les plats et leurs quantités. Les prix se règlent dans « Finances ».
export function MenuSection({ eventId, guestCount, readOnly, quote }: { eventId: string; guestCount: number | null; readOnly: boolean; quote: QuoteLinesApi }) {
  const toast = useToast()
  const [products, setProducts] = useState<Product[]>([])
  const [productId, setProductId] = useState('')
  const [quantity, setQuantity] = useState(guestCount ? String(guestCount) : '1')
  const [error, setError] = useState<string | null>(null)
  const [toDelete, setToDelete] = useState<QuoteLine | null>(null)
  const { lines, field, edit, save, remove, changed } = quote

  useEffect(() => {
    if (!readOnly) listProducts().then(setProducts).catch(() => toast.error('Impossible de charger le catalogue.'))
  }, [readOnly, toast])
  const product = products.find((p) => p.id === productId)

  const add = async () => {
    const q = parseDecimal(quantity)
    if (!product) return setError('Choisissez un produit du catalogue.')
    if (!(q > 0)) return setError('Indiquez une quantité supérieure à 0.')
    setError(null)
    try {
      await addQuoteLine(eventId, { productId: product.id, label: product.name, quantity: q, unitPrice: product.salePrice ?? 0 }, lines?.length ?? 0)
      toast.success(`« ${product.name} » est ajouté au menu.`)
      setProductId('')
      await changed()
    } catch {
      toast.error('Le plat n’a pas pu être ajouté. Réessayez.')
    }
  }

  return (
    <Card title="Menu">
      {lines === null ? <p>Chargement…</p> : lines.length === 0 ? (
        <EmptyState title="Le menu est vide" text={readOnly ? undefined : 'Choisissez un premier produit ci-dessous.'} />
      ) : (
        <ul className="divide-y divide-line">
          {lines.map((l) => (
            <li key={l.id} className="flex min-h-14 items-center gap-3 py-2">
              <p className="min-w-0 flex-1 text-lg font-semibold">{l.label}</p>
              {readOnly ? <p className="text-xl font-semibold tabular-nums">{formatQuantity(l.quantity)}</p> : (
                <>
                  <input aria-label={`Quantité de ${l.label}`} inputMode="decimal" className="min-h-11 w-24 rounded-ui border-2 border-control bg-surface px-3 text-right text-lg font-semibold tabular-nums" value={field(l).q} onChange={(e) => edit(l, 'q', e.target.value)} onBlur={() => void save(l)} />
                  <button type="button" aria-label={`Supprimer ${l.label}`} onClick={() => setToDelete(l)} className="inline-flex h-11 w-11 items-center justify-center rounded-ui hover:bg-accent-soft"><Trash2 className="h-5 w-5" aria-hidden /></button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {!readOnly && (
        <div className="mt-5 rounded-ui bg-tint p-4">
          <div className="grid gap-4 md:grid-cols-[1fr_9rem_auto] md:items-end">
            <Select label="Ajouter un produit du catalogue" value={productId} onChange={(e) => setProductId(e.target.value)}>
              <option value="">Choisir un produit…</option>
              {[...new Set(products.map((p) => p.category))].map((c) => (
                <optgroup key={c} label={c}>{products.filter((p) => p.category === c).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>
              ))}
            </Select>
            <Input label="Quantité" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            <Button icon={<Plus className="h-5 w-5" aria-hidden />} onClick={() => void add()}>Ajouter au menu</Button>
          </div>
          {product?.salePrice != null && <p className="mt-2">Prix du catalogue : {formatEuro(product.salePrice)} par {product.unit}. Vous pourrez l’adapter dans « Finances ».</p>}
          {error && <p role="alert" className="mt-2 font-semibold text-danger">{error}</p>}
        </div>
      )}
      <ConfirmModal
        open={toDelete !== null}
        title="Supprimer cette ligne ?"
        message={toDelete ? `« ${toDelete.label} » sera retiré du menu et du devis.` : ''}
        confirmLabel="Supprimer la ligne"
        danger
        onConfirm={() => { if (toDelete) void remove(toDelete); setToDelete(null) }}
        onCancel={() => setToDelete(null)}
      />
    </Card>
  )
}
