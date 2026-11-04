import { useCallback, useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { listProducts, type Product } from '../../data/products'
import { addQuoteLine, deleteQuoteLine, listQuoteLines, updateQuoteLine, type QuoteLine } from '../../data/quoteLines'
import { formatEuro, parseDecimal } from '../../domain/format'
import { isValidLine, lineSubtotal, quoteTotal } from '../../domain/quote'
import { Button, Card, ConfirmModal, EmptyState, Input, Select, useToast } from '../../ui'
import { useAuth } from '../auth/AuthContext'
import { PriceNotice } from './PriceNotice'

// US12-3 : le devis fait partie du dossier ; client, date, lieu, nombre de personnes et type sont repris
// automatiquement (affichés dans la fiche au-dessus). US4B : chaque ligne sous le prix minimum est signalée (PriceNotice).
// `readOnly` : devis d'un dossier déjà commandé, consultable mais plus modifiable. `onChanged` : prévient la fiche (contrôles, historique).
export function QuotePanel({ eventId, guestCount, readOnly = false, onChanged }: { eventId: string; guestCount: number | null; readOnly?: boolean; onChanged: () => void }) {
  const toast = useToast()
  const { profile } = useAuth()
  const [lines, setLines] = useState<QuoteLine[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [productId, setProductId] = useState('')
  const [quantity, setQuantity] = useState(guestCount ? String(guestCount) : '1')
  const [price, setPrice] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [toDelete, setToDelete] = useState<QuoteLine | null>(null)
  const [drafts, setDrafts] = useState<Record<string, { q: string; p: string }>>({})

  const reload = useCallback(async () => {
    try {
      setLines(await listQuoteLines(eventId))
    } catch {
      toast.error('Impossible de charger les lignes du devis.')
    }
  }, [eventId, toast])
  // Après toute modification : recharge les lignes (badges) et prévient la fiche.
  const changed = async () => {
    await reload()
    onChanged()
  }

  useEffect(() => {
    void reload()
    listProducts().then(setProducts).catch(() => toast.error('Impossible de charger le catalogue.'))
  }, [reload, toast])

  const onProduct = (id: string) => {
    setProductId(id)
    const p = products.find((x) => x.id === id)
    setPrice(p?.salePrice != null ? String(p.salePrice).replace('.', ',') : '') // prix unitaire prérempli
  }

  const add = async () => {
    const product = products.find((p) => p.id === productId)
    const q = parseDecimal(quantity)
    const p = parseDecimal(price)
    if (!product) return setError('Choisissez un produit du catalogue.')
    if (!isValidLine({ quantity: q, unitPrice: p })) return setError('Indiquez une quantité supérieure à 0 et un prix unitaire (0 ou plus).')
    setError(null)
    try {
      await addQuoteLine(eventId, { productId: product.id, label: product.name, quantity: q, unitPrice: p }, lines.length)
      toast.success('La ligne a été ajoutée au devis.')
      setProductId('')
      setPrice('')
      await changed()
    } catch {
      toast.error('La ligne n’a pas pu être ajoutée. Réessayez.')
    }
  }

  const saveLine = async (line: QuoteLine) => {
    const d = drafts[line.id]
    if (!d) return
    const q = parseDecimal(d.q)
    const p = parseDecimal(d.p)
    if (!isValidLine({ quantity: q, unitPrice: p })) {
      toast.error('Quantité supérieure à 0 et prix de 0 ou plus, s’il vous plaît.')
      setDrafts(({ [line.id]: _, ...rest }) => rest)
      return
    }
    if (q === line.quantity && p === line.unitPrice) return
    try {
      await updateQuoteLine(line.id, q, p)
      toast.success('La ligne a été enregistrée.')
      setDrafts(({ [line.id]: _, ...rest }) => rest)
      await changed()
    } catch {
      toast.error('La ligne n’a pas pu être enregistrée.')
    }
  }

  const confirmDelete = async () => {
    if (!toDelete) return
    try {
      await deleteQuoteLine(toDelete.id)
      toast.success('La ligne a été supprimée.')
      await changed()
    } catch {
      toast.error('La ligne n’a pas pu être supprimée.')
    }
    setToDelete(null)
  }

  const total = quoteTotal(lines)
  const field = (l: QuoteLine) => drafts[l.id] ?? { q: String(l.quantity).replace('.', ','), p: String(l.unitPrice).replace('.', ',') }
  const edit = (l: QuoteLine, key: 'q' | 'p', value: string) => setDrafts((d) => ({ ...d, [l.id]: { ...field(l), [key]: value } }))

  return (
    <Card title="Devis">
      {lines.length === 0 ? (
        <EmptyState title="Le devis est vide" text="Ajoutez une première ligne depuis le catalogue ci-dessous." />
      ) : (
        <ul className="divide-y divide-line">
          {lines.map((l) => (
            <li key={l.id} className="grid gap-3 py-4 md:grid-cols-[1fr_7rem_8rem_8rem_auto] md:items-end">
              <p className="font-medium">{l.label}</p>
              <Input label="Quantité" inputMode="decimal" value={field(l).q} disabled={readOnly} onChange={(e) => edit(l, 'q', e.target.value)} onBlur={() => saveLine(l)} />
              <Input label="Prix unitaire (€)" inputMode="decimal" value={field(l).p} disabled={readOnly} onChange={(e) => edit(l, 'p', e.target.value)} onBlur={() => saveLine(l)} />
              <p className="md:pb-2"><span className="block text-sm text-muted">Sous-total</span><span className="font-medium">{formatEuro(lineSubtotal({ quantity: l.quantity, unitPrice: l.unitPrice }))}</span></p>
              {!readOnly && (
                <Button variant="ghost" icon={<Trash2 className="h-5 w-5" aria-hidden />} onClick={() => setToDelete(l)} aria-label={`Supprimer la ligne ${l.label}`}>
                  Supprimer
                </Button>
              )}
              {profile && <PriceNotice line={l} role={profile.role} readOnly={readOnly} onChanged={changed} />}
            </li>
          ))}
        </ul>
      )}

      <p className="mt-4 flex items-baseline justify-between border-t border-rule pt-4 text-xl">
        <span className="font-display text-2xl font-semibold">Total du devis</span>
        <span className="font-medium">{formatEuro(total)}</span>
      </p>

      {!readOnly && <div className="mt-6 space-y-4 rounded-ui border border-line p-4">
        <h3 className="text-xl">Ajouter une ligne</h3>
        <div className="grid gap-4 md:grid-cols-[1fr_8rem_9rem]">
          <Select label="Produit du catalogue" value={productId} onChange={(e) => onProduct(e.target.value)}>
            <option value="">Choisir un produit…</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>{p.category} — {p.name} ({p.unit})</option>
            ))}
          </Select>
          <Input label="Quantité" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          <Input label="Prix unitaire (€)" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
        </div>
        {error && <p role="alert" className="text-danger">{error}</p>}
        <Button icon={<Plus className="h-5 w-5" aria-hidden />} onClick={add}>Ajouter la ligne</Button>
      </div>}

      <ConfirmModal
        open={toDelete !== null}
        title="Supprimer cette ligne ?"
        message={toDelete ? `La ligne « ${toDelete.label} » sera retirée du devis. Cette action est définitive.` : ''}
        confirmLabel="Supprimer la ligne"
        danger
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </Card>
  )
}
