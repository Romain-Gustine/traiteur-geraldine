import { useEffect, useState } from 'react'
import { Gift, Undo2 } from 'lucide-react'
import { listProducts, type Product } from '../../data/products'
import { getMargin, type EventRecord } from '../../data/events'
import { requestOverride } from '../../data/quoteLines'
import { formatEuro, formatQuantity } from '../../domain/format'
import { isOffered, type Margin } from '../../domain/margin'
import { lineSubtotal, quoteTotal } from '../../domain/quote'
import type { Role } from '../../domain/roles'
import { Alert, Button, Card, EmptyState } from '../../ui'
import { PriceNotice } from './PriceNotice'
import { QuoteTrackingCard } from './QuoteTrackingCard'
import type { QuoteLinesApi } from './useQuoteLines'

const Figure = ({ label, value }: { label: string; value: string }) => <div><dt>{label}</dt><dd className="text-2xl font-semibold tabular-nums">{value}</dd></div>

// Section « Finances » : prix ligne par ligne (dérogation et « Offert » compris), total, suivi du devis et, pour le CEO seul, la marge.
export function FinanceSection({ event, role, quote, refreshKey, onEvent }: { event: EventRecord; role: Role; quote: QuoteLinesApi; refreshKey: number; onEvent: (e: EventRecord) => void }) {
  const [margin, setMargin] = useState<(Margin & { soldAtLoss: boolean }) | null>(null)
  const [products, setProducts] = useState<Product[]>([])
  const { lines, field, edit, save, update, changed } = quote
  const readOnly = event.status !== 'devis'
  const isCeo = role === 'admin_ceo'

  useEffect(() => {
    if (isCeo) getMargin(event.id).then(setMargin).catch(() => setMargin(null))
  }, [isCeo, event.id, refreshKey])
  useEffect(() => {
    if (!readOnly) listProducts().then(setProducts).catch(() => undefined)
  }, [readOnly])

  // « Offert » = prix à 0 €, avec demande d'accord au CEO dans le même geste (le CEO accorde lui-même avec un motif).
  const offer = async (id: string) => {
    const l = lines!.find((x) => x.id === id)!
    const ok = await update(l, l.quantity, 0, `« ${l.label} » est offert. ${isCeo ? 'Accordez la dérogation avec un motif.' : 'L’accord du CEO est demandé.'}`)
    if (ok && !isCeo) await requestOverride(l.id).then(changed).catch(() => undefined)
  }
  const backToPrice = (id: string) => {
    const l = lines!.find((x) => x.id === id)!
    void update(l, l.quantity, products.find((p) => p.id === l.productId)?.salePrice ?? l.minPrice, `« ${l.label} » revient au prix du catalogue.`)
  }

  return (
    <div className="space-y-5">
      <Card title="Devis" actions={<p className="text-2xl font-semibold tabular-nums"><span className="sr-only">Total du devis : </span>{formatEuro(quoteTotal(lines ?? []))} <span className="text-sm font-normal">hors TVA</span></p>}>
        {lines === null ? <p>Chargement…</p> : lines.length === 0 ? <EmptyState title="Le devis est vide" text="Ajoutez des plats dans la section « Menu »." /> : (
          <ul className="divide-y divide-line">
            {lines.map((l) => {
              const m = margin?.lines.find((x) => x.id === l.id)
              return (
                <li key={l.id} className="py-3">
                  <div className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 md:grid-cols-[1fr_auto_9rem_auto]">
                    <div className="min-w-0">
                      <p className="font-semibold">{l.label}</p>
                      {m && <p className="text-sm">Marge : {formatEuro(m.margin)}</p>}
                    </div>
                    {readOnly ? <p className="tabular-nums max-md:order-3">{formatQuantity(l.quantity)} × {isOffered(l) ? 'offert' : formatEuro(l.unitPrice)}</p> : (
                      <label className="flex items-center gap-2 max-md:order-3">
                        <span className="tabular-nums">{formatQuantity(l.quantity)} ×</span>
                        <input aria-label={`Prix unitaire de ${l.label} (€)`} inputMode="decimal" className={`min-h-11 w-24 rounded-ui border-2 bg-surface px-3 text-right font-semibold tabular-nums ${l.priceStatus === 'below_min' ? 'border-danger' : 'border-control'}`} value={field(l).p} onChange={(e) => edit(l, 'p', e.target.value)} onBlur={() => void save(l)} />
                        <span>€</span>
                      </label>
                    )}
                    <p className="text-right text-lg font-semibold tabular-nums">{isOffered(l) ? 'Offert' : formatEuro(lineSubtotal(l))}</p>
                    {!readOnly && (isOffered(l)
                      ? <Button variant="ghost" className="max-md:order-4" icon={<Undo2 className="h-5 w-5" aria-hidden />} aria-label={`Ne plus offrir ${l.label}`} onClick={() => backToPrice(l.id)}>Ne plus offrir</Button>
                      : <Button variant="ghost" className="max-md:order-4" icon={<Gift className="h-5 w-5" aria-hidden />} aria-label={`Offrir ${l.label}`} onClick={() => void offer(l.id)}>Offrir</Button>)}
                  </div>
                  <PriceNotice line={l} role={role} readOnly={readOnly} onChanged={() => void changed()} />
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      {margin && lines && lines.length > 0 && (
        <Card title="Marge (visible du CEO seulement)" tone={margin.soldAtLoss ? 'danger' : undefined}>
          <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <Figure label="Total" value={formatEuro(margin.total)} />
            <Figure label="Coût de revient" value={formatEuro(margin.cost)} />
            <Figure label="Marge" value={`${formatEuro(margin.margin)}${margin.marginPct !== null ? ` (${margin.marginPct} %)` : ''}`} />
            {margin.offeredCost > 0 && <Figure label="Coût des lignes offertes" value={formatEuro(margin.offeredCost)} />}
          </dl>
          {margin.soldAtLoss && <Alert tone="danger" className="mt-4" title="Vente à perte : la commande est bloquée">Relevez un prix ou retirez une ligne offerte.</Alert>}
        </Card>
      )}
      <QuoteTrackingCard event={event} onChanged={onEvent} />
    </div>
  )
}
