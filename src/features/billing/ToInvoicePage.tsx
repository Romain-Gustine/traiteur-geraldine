import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, FileText } from 'lucide-react'
import { ApiError } from '../../data/http'
import { exportAllUrl, exportOneUrl, listIssued, listToInvoice, listVat, saveVat, type IssuedInvoice, type ToInvoiceItem, type VatRate } from '../../data/invoices'
import { formatDate, formatEuro, parseDecimal } from '../../domain/format'
import { isValidVatRate } from '../../domain/invoice'
import { Badge, Button, Card, EmptyState, Input, useToast } from '../../ui'

// US8 : « À facturer » = tous les dossiers Clôturé non facturés, du plus ancien au plus récent ; factures émises ; TVA par catégorie.
export function ToInvoicePage() {
  const toast = useToast()
  const [tab, setTab] = useState<'a_facturer' | 'emises'>('a_facturer')
  const [todo, setTodo] = useState<ToInvoiceItem[] | null>(null)
  const [issued, setIssued] = useState<IssuedInvoice[] | null>(null)
  const [vat, setVat] = useState<VatRate[]>([])
  const [rates, setRates] = useState<Record<string, string>>({})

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
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Le taux n’a pas pu être enregistré.')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-4xl">À facturer</h1>
        <a href={exportAllUrl} download className="inline-flex min-h-11 items-center gap-2 rounded-ui border border-line bg-surface px-5 font-medium hover:bg-accent-soft">
          <Download className="h-5 w-5" aria-hidden /> Exporter les nouvelles factures (CSV)
        </a>
      </div>

      <div role="tablist" aria-label="Factures" className="flex gap-2">
        {([['a_facturer', `À facturer${todo ? ` (${todo.length})` : ''}`], ['emises', 'Factures émises']] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`min-h-12 flex-1 rounded-ui border px-4 text-lg font-medium sm:flex-none ${tab === id ? 'border-accent bg-accent text-accent-contrast' : 'border-line bg-surface hover:bg-accent-soft'}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'a_facturer' &&
        (todo === null ? (
          <p className="text-muted">Chargement…</p>
        ) : todo.length === 0 ? (
          <EmptyState title="Rien à facturer" text="Les événements clôturés apparaissent ici, du plus ancien au plus récent." />
        ) : (
          <ul className="space-y-3">
            {todo.map((e) => (
              <li key={e.eventId}>
                <Link to={`/factures/${e.eventId}`} className="block rounded-ui focus-visible:outline-accent">
                  <Card className="hover:bg-accent-soft">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm text-muted">{formatDate(e.eventDate)} · {e.reference} · {e.guestCount} personnes</p>
                        <h2 className="text-2xl">{e.customer}</h2>
                        <p className="text-muted">{e.title}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-2xl font-medium">{formatEuro(e.totalIncl)}</p>
                        <p className="text-sm text-muted">TVA comprise</p>
                        <div className="mt-1">{e.reportSent ? <Badge tone="ok">Rapport reçu</Badge> : <Badge tone="warn">Pas de rapport</Badge>}</div>
                      </div>
                    </div>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        ))}

      {tab === 'emises' &&
        (issued === null ? (
          <p className="text-muted">Chargement…</p>
        ) : issued.length === 0 ? (
          <EmptyState title="Aucune facture émise" />
        ) : (
          <ul className="space-y-3">
            {issued.map((i) => (
              <li key={i.id}>
                <Card className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-medium"><Link className="text-accent underline" to={`/factures/${i.eventId}`}>{i.number}</Link> · {i.customer}</p>
                    <p className="text-sm text-muted">{i.reference} · émise le {formatDate(i.issuedOn)} · {formatEuro(i.totalIncl)} {i.exported ? '· exportée' : '· pas encore exportée'}</p>
                  </div>
                  <a href={exportOneUrl(i.id)} download className="inline-flex min-h-11 items-center gap-2 rounded-ui border border-line px-4 font-medium text-accent hover:bg-accent-soft"><FileText className="h-5 w-5" aria-hidden /> Exporter en CSV</a>
                </Card>
              </li>
            ))}
          </ul>
        ))}

      <Card title="TVA par catégorie de produit">
        <p className="mb-4 text-sm text-muted">Valeurs par défaut à confirmer avec votre comptable. Un changement s’applique aux prochaines factures émises.</p>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {vat.map((v) => (
            <li key={v.category} className="grid grid-cols-[1fr_auto] items-end gap-2">
              <Input label={`${v.category} (%)`} inputMode="decimal" value={rates[v.category] ?? ''} onChange={(e) => setRates((r) => ({ ...r, [v.category]: e.target.value }))} />
              <Button onClick={() => saveRate(v.category)}>Enregistrer</Button>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
