import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Download } from 'lucide-react'
import { ApiError } from '../../data/http'
import { exportAllUrl, exportOneUrl, listIssued, listToInvoice, listVat, saveVat, type IssuedInvoice, type ToInvoiceItem, type VatRate } from '../../data/invoices'
import { formatDate, formatEuro, parseDecimal } from '../../domain/format'
import { isValidVatRate } from '../../domain/invoice'
import { Badge, Button, Card, EmptyState, Input, PageHeader, Search, Table, Tabs, buttonClass, matches, usePaged, useToast } from '../../ui'

// US8 : facturation. « À facturer » = factures générées à la clôture, pas encore transmises ; puis les transmises, et taux de TVA dans leur propre onglet.
export function ToInvoicePage() {
  const toast = useToast()
  const [tab, setTab] = useState<'a_facturer' | 'emises' | 'tva'>('a_facturer')
  const [todo, setTodo] = useState<ToInvoiceItem[] | null>(null)
  const [issued, setIssued] = useState<IssuedInvoice[] | null>(null)
  const [vat, setVat] = useState<VatRate[]>([])
  const [rates, setRates] = useState<Record<string, string>>({})
  const [query, setQuery] = useState('')

  useEffect(() => {
    listToInvoice().then(setTodo).catch(() => setTodo([]))
    listIssued().then(setIssued).catch(() => setIssued([]))
    listVat().then((v) => {
      setVat(v)
      setRates(Object.fromEntries(v.map((x) => [x.category, String(x.rate).replace('.', ',')])))
    }).catch(() => undefined)
  }, [])

  const saveRate = async (category: string) => {
    const n = parseDecimal(rates[category] ?? '')
    if (!isValidVatRate(n)) return toast.error('Indiquez un taux de TVA entre 0 et 100 %.')
    try {
      await saveVat(category, n)
      toast.success(`Le taux de TVA « ${category} » est enregistré (${String(n).replace('.', ',')} %).`)
      setVat((l) => l.map((v) => (v.category === category ? { ...v, rate: n } : v)))
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Le taux n’a pas pu être enregistré.')
    }
  }
  const todoList = (todo ?? []).filter((e) => matches(query, e.customer, e.reference, e.title, e.number))
  const issuedList = (issued ?? []).filter((i) => matches(query, i.customer, i.reference, i.number))
  const a = usePaged(todoList, 8, query)
  const b = usePaged(issuedList, 15, query)

  return (
    <div className="space-y-5">
      <PageHeader title="Facturation">
        {tab === 'emises' && <a href={exportAllUrl} download className={buttonClass('secondary')}><Download className="h-5 w-5" aria-hidden /> Exporter les nouvelles factures (CSV)</a>}
      </PageHeader>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <Tabs label="Facturation" value={tab} onChange={(t) => { setTab(t); setQuery('') }} tabs={[{ id: 'a_facturer', label: 'À facturer', count: todo?.length ?? 0 }, { id: 'emises', label: 'Factures transmises', count: issued?.length ?? 0 }, { id: 'tva', label: 'Taux de TVA' }]} />
        {tab !== 'tva' && <Search className="lg:ml-auto lg:w-80" label="Client ou référence" value={query} onChange={setQuery} />}
      </div>

      {tab === 'a_facturer' && (todo === null ? <p>Chargement…</p> : todoList.length === 0 ? (
        <EmptyState title="Rien à facturer" text="La facture d’un événement arrive ici dès sa clôture." />
      ) : (
        <ul className="space-y-3">
          {a.shown.map((e) => (
            <li key={e.eventId}>
              <Link to={`/factures/${e.eventId}`} className="block rounded-ui">
                <Card className="flex items-center gap-4 hover:bg-accent-soft">
                  <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-6 gap-y-2">
                    <div>
                      <h2>{e.customer}</h2>
                      <p>{e.number} · événement du {formatDate(e.eventDate)}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-4">
                      <Badge tone={e.reportReceived ? 'ok' : 'info'}>{e.reportReceived ? 'Rapport reçu' : 'Rapport attendu'}</Badge>
                      <p className="text-2xl font-semibold tabular-nums">{formatEuro(e.totalIncl)} <span className="text-sm font-normal">TVAC</span></p>
                    </div>
                  </div>
                  <ChevronRight className="h-6 w-6 shrink-0" aria-hidden />
                </Card>
              </Link>
            </li>
          ))}
          {a.more}
        </ul>
      ))}

      {tab === 'emises' && (issued === null ? <p>Chargement…</p> : issuedList.length === 0 ? <EmptyState title="Aucune facture transmise" /> : (
        <>
          <Table caption="Factures transmises" rows={b.shown} rowKey={(i) => i.id} columns={[
            { header: 'Facture', cell: (i) => <Link className="inline-flex min-h-11 items-center font-semibold text-accent-ink underline underline-offset-4" to={`/factures/${i.eventId}`}>{i.number}</Link> },
            { header: 'Client', cell: (i) => i.customer },
            { header: 'Émise le', cell: (i) => formatDate(i.issuedOn), secondary: true },
            { header: 'Total TVAC', cell: (i) => <strong>{formatEuro(i.totalIncl)}</strong>, numeric: true },
            { header: 'Export', cell: (i) => <a href={exportOneUrl(i.id)} download aria-label={`Exporter ${i.number} en CSV`} className="inline-flex min-h-11 items-center gap-2 font-semibold text-accent-ink underline underline-offset-4"><Download className="h-5 w-5" aria-hidden /> {i.exported ? 'Exporter à nouveau' : 'Exporter en CSV'}</a> },
          ]} />
          {b.more}
        </>
      ))}

      {tab === 'tva' && (
        <Card title="TVA par catégorie de produit">
          <p className="mb-4">Valeurs à confirmer avec votre comptable. Un changement s’applique aux prochaines factures.</p>
          <ul className="grid gap-4 md:grid-cols-2">
            {vat.map((v) => (
              <li key={v.category} className="grid grid-cols-[1fr_auto] items-end gap-3">
                <Input label={`${v.category} (%)`} inputMode="decimal" value={rates[v.category] ?? ''} onChange={(e) => setRates((r) => ({ ...r, [v.category]: e.target.value }))} />
                <Button aria-label={`Enregistrer la TVA ${v.category}`} disabled={parseDecimal(rates[v.category] ?? '') === v.rate} onClick={() => void saveRate(v.category)}>Enregistrer</Button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}
