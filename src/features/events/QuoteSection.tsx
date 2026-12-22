import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import type { EventRecord } from '../../data/events'
import { listProducts, type Product } from '../../data/products'
import { addQuoteLine, type QuoteLine } from '../../data/quoteLines'
import { formatEuro, formatQuantity, parseDecimal } from '../../domain/format'
import { lineSubtotal, quoteTotal } from '../../domain/quote'
import type { Role } from '../../domain/roles'
import { Button, Card, ConfirmModal, EmptyState, Input, Select, useToast } from '../../ui'
import { clientName } from './EventsListPage'
import { PriceNotice } from './PriceNotice'
import type { QuoteLinesApi } from './useQuoteLines'

const cell = 'min-h-11 rounded-field border-2 bg-surface px-3 text-right font-semibold tabular-nums'

// Onglet « Devis » : plats, quantités, prix et total au même endroit. Une dérogation se demande sous la ligne concernée.
export function QuoteSection({ event, role, quote }: { event: EventRecord; role: Role; quote: QuoteLinesApi }) {
  const toast = useToast()
  const readOnly = event.status !== 'devis'
  const [products, setProducts] = useState<Product[]>([])
  const [productId, setProductId] = useState('')
  const [quantity, setQuantity] = useState(event.guestCount ? String(event.guestCount) : '1')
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
      await addQuoteLine(event.id, { productId: product.id, label: product.name, quantity: q, unitPrice: product.salePrice ?? 0 }, lines?.length ?? 0)
      toast.success(`« ${product.name} » est ajouté au devis.`)
      setProductId('')
      await changed()
    } catch {
      toast.error('Le plat n’a pas pu être ajouté. Réessayez.')
    }
  }

  return (
    <Card title="Menu et prix" actions={<p className="text-2xl font-semibold tabular-nums"><span className="sr-only">Total du devis : </span>{formatEuro(quoteTotal(lines ?? []))} <span className="text-sm font-normal">hors TVA</span></p>}>
      {lines === null ? <p>Chargement…</p> : lines.length === 0 ? (
        <EmptyState title="Le devis est vide" text={readOnly ? undefined : 'Choisissez un premier produit ci-dessous.'} />
      ) : (
        <ul className="divide-y divide-line">
          {lines.map((l) => (
            <li key={l.id} className="py-2">
              <div className={`grid items-center gap-x-4 gap-y-2 ${readOnly ? 'grid-cols-[1fr_auto] md:grid-cols-[1fr_12rem_8rem]' : 'grid-cols-[1fr_auto_auto] md:grid-cols-[1fr_auto_8rem_auto]'}`}>
                <p className="min-w-0 font-semibold max-md:col-span-full">{l.label}</p>
                {readOnly ? <p className="tabular-nums md:text-right">{formatQuantity(l.quantity)} × {formatEuro(l.unitPrice)}</p> : (
                  <p className="flex flex-wrap items-center gap-2">
                    <input aria-label={`Quantité de ${l.label}`} inputMode="decimal" className={`${cell} w-20 border-control`} value={field(l).q} onChange={(e) => edit(l, 'q', e.target.value)} onBlur={() => void save(l)} />
                    <span aria-hidden>×</span>
                    <input aria-label={`Prix unitaire de ${l.label} (€)`} inputMode="decimal" className={`${cell} w-24 ${l.priceStatus === 'below_min' ? 'border-danger-line' : 'border-control'}`} value={field(l).p} onChange={(e) => edit(l, 'p', e.target.value)} onBlur={() => void save(l)} />
                    <span>€</span>
                  </p>
                )}
                <p className="text-right font-semibold tabular-nums">{formatEuro(lineSubtotal(l))}</p>
                {!readOnly && <button type="button" aria-label={`Supprimer ${l.label}`} onClick={() => setToDelete(l)} className="inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-accent-soft"><Trash2 className="h-5 w-5" aria-hidden /></button>}
              </div>
              <PriceNotice line={l} customer={clientName(event)} role={role} readOnly={readOnly} onChanged={() => void changed()} />
            </li>
          ))}
        </ul>
      )}
      {!readOnly && (
        <div className="mt-4 rounded-ui bg-tint p-4">
          <div className="grid gap-4 md:grid-cols-[1fr_9rem_auto] md:items-end">
            <Select label="Ajouter un produit du catalogue" value={productId} onChange={(e) => setProductId(e.target.value)}>
              <option value="">Choisir un produit…</option>
              {[...new Set(products.map((p) => p.category))].map((c) => (
                <optgroup key={c} label={c}>{products.filter((p) => p.category === c).map((p) => <option key={p.id} value={p.id}>{p.name}{p.salePrice != null ? ` (${formatEuro(p.salePrice)})` : ''}</option>)}</optgroup>
              ))}
            </Select>
            <Input label="Quantité" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            <Button icon={<Plus className="h-5 w-5" aria-hidden />} onClick={() => void add()}>Ajouter</Button>
          </div>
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
