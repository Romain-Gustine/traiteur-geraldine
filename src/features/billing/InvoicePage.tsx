import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Download, FileCheck2, Printer } from 'lucide-react'
import { ApiError } from '../../data/http'
import { exportOneUrl, getInvoice, issueInvoice, listIssued, type InvoiceView } from '../../data/invoices'
import { formatDate, formatEuro, formatQuantity } from '../../domain/format'
import { Alert, Badge, Button, ConfirmModal, Disclosure, PageHeader, buttonClass, useToast } from '../../ui'
import { ReportView } from '../reports/ReportSection'

// US8 : facture préremplie (quantités et prix finaux, TVA par catégorie), rapport d'événement consultable avant l'émission,
// « Marquer comme facturé », export CSV et vue imprimable. Le numéro est attribué par le serveur.
export function InvoicePage() {
  const { eventId = '' } = useParams()
  const toast = useToast()
  const [inv, setInv] = useState<InvoiceView | null | undefined>(undefined)
  const [invoiceId, setInvoiceId] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const v = await getInvoice(eventId)
      setInv(v)
      if (v.issued) setInvoiceId((await listIssued()).find((i) => i.eventId === eventId)?.id ?? null)
    } catch {
      setInv(null)
    }
  }, [eventId])
  useEffect(() => {
    void load()
  }, [load])

  if (inv === undefined) return <p className="text-muted">Chargement…</p>
  if (inv === null) return <p>Cette facture est introuvable : seul un dossier clôturé peut être facturé. <Link className="text-accent-ink underline" to="/a-facturer">Retour à la liste</Link></p>

  const issue = async () => {
    setConfirm(false)
    setBusy(true)
    try {
      const r = await issueInvoice(eventId)
      toast.success(`Le dossier est marqué comme facturé : facture ${r.number}.`)
      await load()
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'La facture n’a pas pu être émise. Réessayez.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <Link to="/a-facturer" className="inline-flex min-h-11 items-center gap-2 text-accent-ink print:hidden"><ArrowLeft className="h-5 w-5" aria-hidden /> Facturation</Link>

      <PageHeader title={inv.issued ? `Facture ${inv.number}` : 'Facture à émettre'}>
        <Badge tone={inv.issued ? 'ok' : 'warn'}>{inv.issued ? 'Facturé' : 'À facturer'}</Badge>
        {inv.issued && invoiceId && <a href={exportOneUrl(invoiceId)} download className={buttonClass('secondary')}><Download className="h-5 w-5" aria-hidden /> Exporter en CSV</a>}
        <Button icon={<Printer className="h-5 w-5" aria-hidden />} onClick={() => window.print()}>Imprimer</Button>
        {!inv.issued && <Button variant="primary" icon={<FileCheck2 className="h-5 w-5" aria-hidden />} loading={busy} onClick={() => setConfirm(true)}>Marquer comme facturé</Button>}
      </PageHeader>

      {/* Rapport d'événement (US2) : à lire avant d'émettre la facture. Un écart ou un incident se voit sans l'ouvrir. */}
      <div className="print:hidden">
        {inv.report ? (
          <Disclosure summary={<span className="flex flex-wrap items-center justify-between gap-3">Rapport du maître d’hôtel {(inv.report.gaps || inv.report.incidents) && <Badge tone="warn">{inv.report.gaps ? 'Écart constaté : à lire' : 'Incident signalé'}</Badge>}</span>}>
            <ReportView r={{ course: inv.report.course ?? '', incidents: inv.report.incidents ?? '', clientRemarks: inv.report.clientRemarks ?? '', gaps: inv.report.gaps ?? '', author: inv.report.author, sentAt: inv.report.sentAt }} />
          </Disclosure>
        ) : <Alert tone="warn" title="Aucun rapport du maître d’hôtel">Vous pouvez tout de même facturer.</Alert>}
      </div>

      <article className="rounded-ui border border-line bg-surface p-6 shadow-soft print:border-0 print:p-0 print:shadow-none">
        <header className="flex flex-wrap justify-between gap-6 border-b border-line pb-4">
          <div>
            <p className="font-display text-3xl font-semibold">Traiteur Géraldine</p>
            <p className="text-sm">Exemple fictif</p>
          </div>
          <div className="tabular-nums sm:text-right">
            <p className="font-semibold">{inv.issued ? `Facture ${inv.number}` : 'Projet de facture'}</p>
            <p className="text-sm">{inv.issuedOn ? `Émise le ${formatDate(inv.issuedOn)}` : 'Pas encore émise'}</p>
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

      <ConfirmModal
        open={confirm}
        title="Marquer ce dossier comme facturé ?"
        message="Un numéro de facture sera attribué et les lignes seront figées. Le dossier quittera la liste « À facturer »."
        confirmLabel="Marquer comme facturé"
        onConfirm={issue}
        onCancel={() => setConfirm(false)}
      />
    </div>
  )
}
