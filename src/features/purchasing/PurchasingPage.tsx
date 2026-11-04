import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CircleAlert, FileText, RefreshCw } from 'lucide-react'
import { ApiError } from '../../data/http'
import { generateOrders, getPlan, listOrders, type OrderSummary, type Plan } from '../../data/purchasing'
import { addDays } from '../../domain/dates'
import { formatDate, formatDateTime, formatQuantity, todayIso } from '../../domain/format'
import { PO_STATUS_LABELS } from '../../domain/purchasing'
import { Badge, Button, Card, ConfirmModal, EmptyState, Input, Table, useToast, type Column } from '../../ui'
import { RecipesTab } from './RecipesTab'
import { StockTab } from './StockTab'

type Tab = 'plan' | 'bons' | 'stock' | 'recettes'

// US9 : production et achats pour une date ou une période. Préparations (produit, portions) et achats (nécessaire, stock,
// à acheter) calculés depuis les dossiers Commandé et En cours ; recette incomplète = produit bloqué, signalé clairement.
export function PurchasingPage() {
  const toast = useToast()
  const [tab, setTab] = useState<Tab>('plan')
  const [from, setFrom] = useState(todayIso())
  const [to, setTo] = useState(addDays(todayIso(), 7))
  const [plan, setPlan] = useState<Plan | null>(null)
  const [orders, setOrders] = useState<OrderSummary[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)

  const calculate = useCallback(() => {
    setPlan(null)
    getPlan(from, to).then(setPlan).catch((e) => toast.error(e instanceof ApiError ? e.message : 'Le calcul a échoué. Réessayez.'))
  }, [from, to, toast])
  useEffect(() => {
    calculate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (tab === 'bons') listOrders().then(setOrders).catch(() => setOrders([]))
  }, [tab])

  const generate = async () => {
    setConfirm(false)
    setBusy(true)
    try {
      const r = await generateOrders(from, to)
      toast.success(`${r.orders.length} bon${r.orders.length > 1 ? 's' : ''} de commande généré${r.orders.length > 1 ? 's' : ''} (un par fournisseur), en brouillon.`)
      setTab('bons')
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Les bons de commande n’ont pas pu être générés.')
    } finally {
      setBusy(false)
    }
  }

  const purchaseCols: Column<Plan['purchases'][number]>[] = [
    { header: 'Ingrédient', cell: (p) => <span className="font-medium">{p.name}</span> },
    { header: 'Nécessaire', cell: (p) => `${formatQuantity(p.needed)} ${p.unit}`, className: 'text-right' },
    { header: 'En stock', cell: (p) => `${formatQuantity(p.stock)} ${p.unit}`, className: 'text-right' },
    { header: 'À acheter', cell: (p) => <span className={p.toBuy > 0 ? 'font-medium' : 'text-muted'}>{p.toBuy > 0 ? `${formatQuantity(p.toBuy)} ${p.unit}` : 'Rien'}</span>, className: 'text-right' },
    { header: 'Fournisseur', cell: (p) => p.supplier ?? '—' },
    { header: 'Stock', cell: (p) => (p.belowMin ? <Badge tone="warn">Sous le minimum</Badge> : <span className="text-muted">Correct</span>) },
  ]

  return (
    <div className="space-y-6">
      <h1 className="text-4xl">Production et achats</h1>

      <div role="tablist" aria-label="Sections" className="flex flex-wrap gap-2">
        {([['plan', 'Production et achats'], ['bons', 'Bons de commande'], ['stock', 'Stock'], ['recettes', 'Fiches recettes']] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`min-h-12 flex-1 rounded-ui border px-4 text-lg font-medium sm:flex-none ${tab === id ? 'border-accent bg-accent text-accent-contrast' : 'border-line bg-surface hover:bg-accent-soft'}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'plan' && (
        <>
          <div className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Input label="Du" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            <Input label="Au (inclus)" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            <Button icon={<RefreshCw className="h-5 w-5" aria-hidden />} onClick={calculate}>Recalculer</Button>
          </div>

          {!plan ? (
            <p className="text-muted">Calcul en cours…</p>
          ) : (
            <>
              <p className="text-muted">{plan.events.length} événement{plan.events.length > 1 ? 's' : ''} commandé{plan.events.length > 1 ? 's' : ''} ou en cours du {formatDate(plan.from)} au {formatDate(plan.to)}{plan.events.length > 0 && <> :{' '}
                {plan.events.map((e, i) => <span key={e.id}>{i > 0 && ', '}<Link className="text-accent underline" to={`/fiche/${e.id}`}>{e.reference}</Link> ({formatDate(e.date)})</span>)}</>}.</p>

              {plan.lastGenerated && (
                <div role="status" className={`rounded-ui border p-4 ${plan.lastGenerated.differences.length > 0 ? 'border-warn bg-warn-bg text-warn' : 'border-line bg-surface text-muted'}`}>
                  <p className="font-medium">Dernière liste générée le {formatDateTime(plan.lastGenerated.at)}</p>
                  {plan.lastGenerated.differences.length === 0 ? <p>Aucun écart depuis : la liste est à jour.</p> : (
                    <>
                      <p>Des commandes ont changé depuis. Écarts à prendre en compte :</p>
                      <ul className="ml-5 mt-1 list-disc">{plan.lastGenerated.differences.map((d) => <li key={d}>{d}</li>)}</ul>
                    </>
                  )}
                </div>
              )}

              {plan.blocked.length > 0 && (
                <div role="alert" className="rounded-ui border border-danger bg-danger-bg p-4 text-danger">
                  <p className="flex items-center gap-2 font-medium"><CircleAlert className="h-5 w-5" aria-hidden /> Calcul impossible pour {plan.blocked.length} produit{plan.blocked.length > 1 ? 's' : ''} : fiche recette incomplète</p>
                  <ul className="ml-7 mt-2 list-disc space-y-1">{plan.blocked.map((b) => <li key={b.productId}>{b.reason}</li>)}</ul>
                  <button type="button" className="mt-2 min-h-11 font-medium underline" onClick={() => setTab('recettes')}>Compléter les fiches recettes</button>
                </div>
              )}

              <Card title="À préparer">
                {plan.preparations.length === 0 ? <p className="text-muted">Aucune préparation calculée sur cette période.</p> : (
                  <Table caption="Préparations" rows={plan.preparations} rowKey={(p) => p.productId}
                    columns={[{ header: 'Produit', cell: (p) => <span className="font-medium">{p.name}</span> }, { header: 'Portions', cell: (p) => formatQuantity(p.portions), className: 'text-right' }, { header: 'Dossiers', cell: (p) => p.events, className: 'text-right' }]} />
                )}
              </Card>

              <Card title="À acheter">
                {plan.purchases.length === 0 ? <EmptyState title="Aucun achat calculé" text="Aucun produit calculable sur cette période." /> : <Table caption="Achats" rows={plan.purchases} rowKey={(p) => p.ingredientId} columns={purchaseCols} />}
              </Card>

              {plan.belowMinimum.length > 0 && (
                <Card title="Sous le stock minimum">
                  <ul className="grid gap-x-8 gap-y-1 sm:grid-cols-2">
                    {plan.belowMinimum.map((i) => <li key={i.id} className="flex justify-between gap-3 border-b border-line py-1"><span>{i.name}</span><span className="text-warn">{formatQuantity(i.stock)} / minimum {formatQuantity(i.minStock)} {i.unit}</span></li>)}
                  </ul>
                </Card>
              )}

              <div>
                <Button variant="primary" icon={<FileText className="h-5 w-5" aria-hidden />} loading={busy} onClick={() => (plan.blocked.length > 0 ? setConfirm(true) : void generate())}>Générer les bons de commande</Button>
              </div>
              <ConfirmModal
                open={confirm}
                title="Générer les bons de commande ?"
                message={`${plan.blocked.length} produit${(plan.blocked.length ?? 0) > 1 ? 's sont bloqués' : ' est bloqué'} (fiche recette incomplète) : leurs ingrédients ne figureront pas dans les bons. Complétez d’abord les fiches si vous le pouvez.`}
                confirmLabel="Générer quand même"
                onConfirm={generate}
                onCancel={() => setConfirm(false)}
              />
            </>
          )}
        </>
      )}

      {tab === 'bons' &&
        (orders === null ? (
          <p className="text-muted">Chargement…</p>
        ) : orders.length === 0 ? (
          <EmptyState title="Aucun bon de commande" text="Générez-les depuis l’onglet « Production et achats »." />
        ) : (
          <ul className="space-y-3">
            {orders.map((o) => (
              <li key={o.id}>
                <Link to={`/achats/bons/${o.id}`} className="block rounded-ui focus-visible:outline-accent">
                  <Card className="flex flex-wrap items-center justify-between gap-3 hover:bg-accent-soft">
                    <div>
                      <p className="text-xl font-medium">{o.number} · {o.supplier}</p>
                      <p className="text-sm text-muted">{o.lines} ligne{o.lines > 1 ? 's' : ''} · période du {formatDate(o.periodStart)} au {formatDate(o.periodEnd)} · créé le {formatDateTime(o.createdAt)}</p>
                    </div>
                    <Badge tone={o.status === 'envoye' ? 'ok' : 'warn'}>{PO_STATUS_LABELS[o.status]}</Badge>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        ))}

      {tab === 'stock' && <StockTab />}
      {tab === 'recettes' && <RecipesTab onChanged={calculate} />}
    </div>
  )
}
