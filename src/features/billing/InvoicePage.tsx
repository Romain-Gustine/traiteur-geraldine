import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Download, Printer, Send } from 'lucide-react'
import { ApiError } from '../../data/http'
import { exportOneUrl, getInvoice, markInvoiceSent, type InvoiceView } from '../../data/invoices'
import { formatDate, formatEuro, formatQuantity } from '../../domain/format'
import { Alert, Badge, Button, PageHeader, buttonClass, useToast } from '../../ui'

// US8 et 6.3 : facture générée automatiquement à la clôture (détail, TVA, total TTC). Ici on la relit, on l'imprime, on l'exporte,
// puis on indique qu'elle est transmise au client.
export function InvoicePage() {
  const { eventId = '' } = useParams()
  const toast = useToast()
  const [inv, setInv] = useState<InvoiceView | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => getInvoice(eventId).then(setInv).catch(() => setInv(null)), [eventId])
  useEffect(() => {
    void load()
  }, [load])

  if (inv === undefined) return <p>Chargement…</p>
  if (inv === null) return <p>Cette facture n’existe pas encore : elle est générée à la clôture du dossier. <Link className="text-accent-ink underline" to="/a-facturer">Retour à la liste</Link></p>

  const send = async () => {
    setBusy(true)
    try {
      await markInvoiceSent(eventId)
      toast.success(`La facture ${inv.number} est marquée comme transmise.`)
      await load()
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'L’enregistrement a échoué. Réessayez.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <Link to="/a-facturer" className="inline-flex min-h-11 items-center gap-2 font-semibold text-accent-ink print:hidden"><ArrowLeft className="h-5 w-5" aria-hidden /> Facturation</Link>
      <PageHeader title={`Facture ${inv.number}`}>
        <Badge tone={inv.sentAt ? 'ok' : 'warn'}>{inv.sentAt ? 'Transmise au client' : 'À transmettre'}</Badge>
        <a href={exportOneUrl(inv.id)} download className={buttonClass('secondary')}><Download className="h-5 w-5" aria-hidden /> Exporter en CSV</a>
        <Button icon={<Printer className="h-5 w-5" aria-hidden />} onClick={() => window.print()}>Imprimer</Button>
        {!inv.sentAt && <Button variant="primary" icon={<Send className="h-5 w-5" aria-hidden />} loading={busy} onClick={() => void send()}>Marquer comme transmise</Button>}
      </PageHeader>
      <Alert tone={inv.reportReceived ? 'ok' : 'info'} className="print:hidden" title={inv.reportReceived ? 'Rapport du maître d’hôtel reçu' : 'Rapport du maître d’hôtel pas encore reçu'} />

      <article className="rounded-card border border-line bg-surface p-6 shadow-card print:border-0 print:p-0 print:shadow-none">
        <header className="flex flex-wrap justify-between gap-6 border-b border-line pb-4">
          <div>
            <p className="font-display text-3xl font-semibold">Traiteur Géraldine</p>
            <p className="text-sm">Exemple fictif</p>
          </div>
          <div className="tabular-nums sm:text-right">
            <p className="font-semibold">Facture {inv.number}</p>
            <p className="text-sm">Émise le {formatDate(inv.issuedOn)}</p>
            <p className="text-sm">Événement {inv.event.reference} du {formatDate(inv.event.eventDate)}</p>
          </div>
        </header>

        <section className="py-4">
          <p className="text-sm">Facturé à</p>
          <p className="font-semibold">{inv.customer?.company ?? inv.customer?.name}</p>
          {inv.customer?.company && <p>{inv.customer.name}</p>}
          <p className="text-sm">{[inv.customer?.email, inv.customer?.phone].filter(Boolean).join(' · ')}</p>
          <p className="mt-2">{inv.event.title}, {inv.event.location}, {inv.event.guestCount} personnes</p>
        </section>

        <div className="overflow-x-auto">
          <table className="table-fiches w-full text-left">
            <caption className="sr-only">Lignes de la facture</caption>
            <thead>
              <tr className="border-b-2 border-control bg-tint text-sm">
                <th scope="col" className="px-3 py-2 font-semibold">Désignation</th>
                <th scope="col" className="px-3 py-2 text-right font-semibold">Quantité</th>
                <th scope="col" className="px-3 py-2 text-right font-semibold">Prix unitaire</th>
                <th scope="col" className="px-3 py-2 text-right font-semibold">TVA</th>
                <th scope="col" className="px-3 py-2 text-right font-semibold">Total HT</th>
              </tr>
            </thead>
            <tbody>
              {inv.lines.map((l, i) => (
                <tr key={i} className="border-b border-line last:border-0">
                  <td className="px-3 py-2">{l.label}</td>
                  <td data-label="Quantité" className="px-3 py-2 text-right tabular-nums">{formatQuantity(l.quantity)}</td>
                  <td data-label="Prix unitaire" className="px-3 py-2 text-right tabular-nums">{formatEuro(l.unitPrice)}</td>
                  <td data-label="TVA" className="px-3 py-2 text-right tabular-nums">{formatQuantity(l.vatRate)} %</td>
                  <td data-label="Total HT" className="px-3 py-2 text-right tabular-nums">{formatEuro(l.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <dl className="ml-auto mt-4 max-w-sm space-y-1 border-t border-line pt-4">
          <div className="flex justify-between"><dt>Total hors TVA</dt><dd>{formatEuro(inv.totalExcl)}</dd></div>
          {inv.vat.map((v) => (
            <div key={v.rate} className="flex justify-between"><dt>TVA {formatQuantity(v.rate)} % sur {formatEuro(v.base)}</dt><dd>{formatEuro(v.vat)}</dd></div>
          ))}
          <div className="flex justify-between border-t border-line pt-2 text-xl font-semibold"><dt>Total TTC</dt><dd>{formatEuro(inv.totalIncl)}</dd></div>
        </dl>
      </article>

    </div>
  )
}
