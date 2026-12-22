import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, FileText, RefreshCw } from 'lucide-react'
import { ApiError } from '../../data/http'
import { generateOrders, getPlan, listOrders, type OrderSummary, type Plan } from '../../data/purchasing'
import { addDays } from '../../domain/dates'
import { formatDate, formatDateTime, formatQuantity, formatWeekdayShort, todayIso } from '../../domain/format'
import { PO_STATUS_LABELS } from '../../domain/purchasing'
import { Alert, Badge, Button, Card, ConfirmModal, Disclosure, EmptyState, Input, PageHeader, Search, Switch, Table, Tabs, matches, usePaged, useToast } from '../../ui'
import { RecipesTab } from './RecipesTab'
import { StockTab } from './StockTab'

type Tab = 'preparer' | 'acheter' | 'alertes' | 'bons' | 'stock' | 'recettes'

// US9 : production et achats d'une période, calculés depuis les dossiers Commandé et En cours. Un onglet par question :
// que préparer, qu'acheter, qu'est-ce qui coince. Une recette incomplète bloque son produit et devient une alerte.
export function PurchasingPage() {
  const toast = useToast()
  const [tab, setTab] = useState<Tab>('preparer')
  const [from, setFrom] = useState(todayIso())
  const [to, setTo] = useState(addDays(todayIso(), 7))
  const [plan, setPlan] = useState<Plan | null>(null)
  const [orders, setOrders] = useState<OrderSummary[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [query, setQuery] = useState('')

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
      toast.success(`${r.orders.length} bon${r.orders.length > 1 ? 's' : ''} de commande créé${r.orders.length > 1 ? 's' : ''}, un par fournisseur.`)
      setTab('bons')
      calculate()
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Les bons de commande n’ont pas pu être générés.')
    } finally {
      setBusy(false)
    }
  }

  // Achats regroupés par fournisseur ; par défaut, seulement ce qui doit être acheté.
  const groups = useMemo(() => {
    const m = new Map<string, Plan['purchases']>()
    for (const p of plan?.purchases ?? []) {
      if (!showAll && p.toBuy <= 0) continue
      const k = p.supplier ?? 'Sans fournisseur'
      m.set(k, [...(m.get(k) ?? []), p])
    }
    return [...m].sort(([a], [b]) => a.localeCompare(b, 'fr'))
  }, [plan, showAll])
  const preps = usePaged(plan?.preparations ?? [], 15, plan?.from)
  const orderPage = usePaged((orders ?? []).filter((o) => matches(query, o.number, o.supplier)), 10, query)
  const differences = plan?.lastGenerated?.differences ?? []
  const alerts = (plan?.blocked.length ?? 0) + (differences.length > 0 ? 1 : 0) + (plan?.belowMinimum.length ? 1 : 0)
  const planned = tab === 'preparer' || tab === 'acheter' || tab === 'alertes'

  return (
    <div className="space-y-5">
      <PageHeader title="Production et achats">
        {tab === 'acheter' && plan && plan.purchases.some((p) => p.toBuy > 0) && <Button variant="primary" icon={<FileText className="h-5 w-5" aria-hidden />} loading={busy} onClick={() => (plan.blocked.length > 0 ? setConfirm(true) : void generate())}>Générer les bons de commande</Button>}
      </PageHeader>
      <Tabs label="Sections" value={tab} onChange={setTab} tabs={[
        { id: 'preparer', label: 'À préparer' }, { id: 'acheter', label: 'À acheter' }, { id: 'alertes', label: 'Alertes', count: alerts, tone: alerts > 0 ? 'warn' : undefined },
        { id: 'bons', label: 'Bons de commande' }, { id: 'stock', label: 'Stock' }, { id: 'recettes', label: 'Recettes' },
      ]} />

      {planned && (
        <div className="grid gap-3 sm:grid-cols-[11rem_11rem_auto_1fr] sm:items-end max-sm:grid-cols-2">
          <Input label="Du" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Input label="Au (inclus)" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          <Button className="max-sm:col-span-2" icon={<RefreshCw className="h-5 w-5" aria-hidden />} onClick={calculate}>Calculer</Button>
        </div>
      )}
      {planned && !plan && <p>Calcul en cours…</p>}
      {planned && plan && tab !== 'alertes' && (
        <Disclosure summary={`${plan.events.length} événement${plan.events.length > 1 ? 's' : ''} inclus`}>
          {plan.events.length === 0 ? <p>Aucune commande du {formatDate(plan.from)} au {formatDate(plan.to)}.</p> : (
            <ul className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
              {plan.events.map((e) => <li key={e.id} className="border-b border-line"><Link className="flex min-h-11 items-center justify-between gap-3 text-accent-ink underline underline-offset-4" to={`/fiche/${e.id}`}>{e.reference}<span>{formatWeekdayShort(e.date)}, {e.guests} pers.</span></Link></li>)}
            </ul>
          )}
        </Disclosure>
      )}

      {tab === 'preparer' && plan && (plan.preparations.length === 0 ? <EmptyState title="Rien à préparer sur cette période" text="Choisissez une période plus longue." /> : (
        <>
          <Table caption="Préparations" rows={preps.shown} rowKey={(p) => p.productId} columns={[
            { header: 'Plat', cell: (p) => <span className="font-semibold">{p.name}</span> },
            { header: 'Portions', cell: (p) => <strong className="text-lg">{formatQuantity(p.portions)}</strong>, numeric: true },
            { header: 'Événements', cell: (p) => p.events, numeric: true, secondary: true },
          ]} />
          {preps.more}
        </>
      ))}

      {tab === 'acheter' && plan && (
        <>
          <div className="max-w-md"><Switch label="Tout afficher" hint="Montre aussi ce qui est déjà en stock" checked={showAll} onChange={setShowAll} /></div>
          {groups.length === 0 ? <EmptyState title="Rien à acheter" text="Le stock couvre toute la période." /> : (
            <div className="space-y-3">
              {groups.map(([supplier, lines], i) => (
                <Disclosure key={supplier} open={i === 0} summary={<span className="flex items-center justify-between gap-3"><span className="text-lg">{supplier}</span><span>{lines.length} article{lines.length > 1 ? 's' : ''}</span></span>}>
                  <Table caption={`Achats chez ${supplier}`} rows={lines} rowKey={(p) => p.ingredientId} columns={[
                    { header: 'Ingrédient', cell: (p) => <span className="font-semibold">{p.name}</span> },
                    { header: 'À acheter', cell: (p) => <strong className="text-lg">{p.toBuy > 0 ? `${formatQuantity(p.toBuy)} ${p.unit}` : 'Rien'}</strong>, numeric: true },
                    { header: 'Nécessaire', cell: (p) => `${formatQuantity(p.needed)} ${p.unit}`, numeric: true, secondary: true },
                    { header: 'En stock', cell: (p) => `${formatQuantity(p.stock)} ${p.unit}`, numeric: true, secondary: true },
                  ]} />
                </Disclosure>
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'alertes' && plan && (alerts === 0 ? <EmptyState title="Aucune alerte" text="Les recettes sont complètes et le stock est suffisant." /> : (
        <div className="space-y-4">
          {plan.blocked.map((b) => <Alert key={b.productId} tone="danger" title={`${b.name} : recette incomplète, ${formatQuantity(b.portions)} portions non calculées`}><button type="button" className="min-h-11 font-semibold underline underline-offset-4" onClick={() => setTab('recettes')}>Compléter la recette</button></Alert>)}
          {differences.length > 0 && (
            <Alert tone="warn" title="Des commandes ont changé depuis les derniers bons">
              <p>Bons générés le {formatDateTime(plan.lastGenerated!.at)}. À prendre en compte :</p>
              <ul className="mt-1 space-y-1 font-semibold">{differences.slice(0, 6).map((d) => <li key={d}>{d}</li>)}</ul>
              {differences.length > 6 && <details className="mt-1"><summary className="min-h-11 cursor-pointer py-2 font-semibold underline underline-offset-4">Voir les {differences.length - 6} autres écarts</summary><ul className="space-y-1 font-semibold">{differences.slice(6).map((d) => <li key={d}>{d}</li>)}</ul></details>}
            </Alert>
          )}
          {plan.belowMinimum.length > 0 && (
            <Alert tone="warn" title={`${plan.belowMinimum.length} ingrédient${plan.belowMinimum.length > 1 ? 's' : ''} sous le stock minimum`}>
              <ul className="space-y-1">{plan.belowMinimum.map((i) => <li key={i.id}><strong>{i.name}</strong> : {formatQuantity(i.stock)} {i.unit}, minimum {formatQuantity(i.minStock)}</li>)}</ul>
            </Alert>
          )}
        </div>
      ))}

      {tab === 'bons' && (orders === null ? <p>Chargement…</p> : orders.length === 0 ? <EmptyState title="Aucun bon de commande" text="Créez-les depuis l’onglet « À acheter »." /> : (
        <>
          <Search className="max-w-md" label="Fournisseur ou numéro" value={query} onChange={setQuery} />
          {orderPage.shown.length === 0 && <EmptyState title="Aucun bon trouvé" />}
          <ul className="space-y-3">
            {orderPage.shown.map((o) => (
              <li key={o.id}>
                <Link to={`/achats/bons/${o.id}`} className="block rounded-ui">
                  <Card className="flex items-center gap-4 hover:bg-accent-soft">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-3">
                      <div><h2>{o.supplier}</h2><p>{o.number} · {o.lines} article{o.lines > 1 ? 's' : ''}</p></div>
                      <Badge tone={o.status === 'envoye' ? 'ok' : 'warn'}>{PO_STATUS_LABELS[o.status]}</Badge>
                    </div>
                    <ChevronRight className="h-6 w-6 shrink-0" aria-hidden />
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
          {orderPage.more}
        </>
      ))}

      {tab === 'stock' && <StockTab />}
      {tab === 'recettes' && <RecipesTab onChanged={calculate} />}

      <ConfirmModal
        open={confirm}
        title="Générer les bons de commande ?"
        message={`${plan?.blocked.length ?? 0} recette${(plan?.blocked.length ?? 0) > 1 ? 's sont incomplètes' : ' est incomplète'} : ces ingrédients ne figureront pas dans les bons.`}
        confirmLabel="Générer quand même"
        onConfirm={() => void generate()}
        onCancel={() => setConfirm(false)}
      />
    </div>
  )
}
