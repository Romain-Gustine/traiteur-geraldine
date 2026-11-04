import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Download, FileCheck2, Printer } from 'lucide-react'
import { ApiError } from '../../data/http'
import { exportOneUrl, getInvoice, issueInvoice, listIssued, type InvoiceView } from '../../data/invoices'
import { formatDate, formatDateTime, formatEuro, formatQuantity } from '../../domain/format'
import { Badge, Button, Card, ConfirmModal, useToast } from '../../ui'

const Report = ({ r }: { r: NonNullable<InvoiceView['report']> }) => (
  <dl className="space-y-3">
    {([['Déroulement', r.course], ['Incidents', r.incidents], ['Remarques du client', r.clientRemarks], ['Écarts constatés (quantités, horaires)', r.gaps]] as const).map(([label, text]) => (
      <div key={label}>
        <dt className="text-sm text-muted">{label}</dt>
        <dd className="whitespace-pre-line">{text || '—'}</dd>
      </div>
    ))}
    <p className="text-sm text-muted">Rédigé par {r.author}{r.sentAt ? `, envoyé le ${formatDateTime(r.sentAt)}` : ''}</p>
  </dl>
)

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
  if (inv === null) return <p>Cette facture est introuvable : seul un dossier clôturé peut être facturé. <Link className="text-accent underline" to="/a-facturer">Retour à la liste</Link></p>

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
    <div className="space-y-6">
      <Link to="/a-facturer" className="inline-flex min-h-11 items-center gap-2 text-accent print:hidden"><ArrowLeft className="h-5 w-5" aria-hidden /> Retour à la facturation</Link>

      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-4xl">{inv.issued ? `Facture ${inv.number}` : 'Facture à émettre'}</h1>
        {inv.issued ? <Badge tone="ok">Facturé</Badge> : <Badge tone="warn">À facturer</Badge>}
      </div>

      {/* Rapport d'événement (US2) : à lire avant d'émettre la facture. */}
      <Card title="Rapport d’événement" className="print:hidden">
        {inv.report ? (
          <details open={!inv.issued}>
            <summary className="mb-3 min-h-11 cursor-pointer font-medium text-accent">Afficher ou masquer le rapport</summary>
            <Report r={inv.report} />
          </details>
        ) : (
          <p className="text-warn">Aucun rapport n’a été envoyé par le maître d’hôtel pour cet événement. Vous pouvez tout de même facturer.</p>
        )}
      </Card>

      <article className="rounded-ui border border-line bg-surface p-6 shadow-soft print:border-0 print:p-0 print:shadow-none">
        <header className="flex flex-wrap justify-between gap-6 border-b border-rule pb-4">
          <div>
            <p className="font-display text-3xl font-semibold">Traiteur Géraldine</p>
            <p className="text-sm text-muted">Exemple fictif — prototype</p>
          </div>
          <div className="text-right">
            <p className="font-medium">{inv.issued ? `Facture ${inv.number}` : 'Projet de facture'}</p>
            <p className="text-sm text-muted">{inv.issuedOn ? `Émise le ${formatDate(inv.issuedOn)}` : 'Pas encore émise'}</p>
            <p className="text-sm text-muted">Événement {inv.event.reference} du {formatDate(inv.event.eventDate)}</p>
          </div>
        </header>

        <section className="py-4">
          <p className="text-sm text-muted">Facturé à</p>
          <p className="font-medium">{inv.customer?.company ?? inv.customer?.name}</p>
          {inv.customer?.company && <p>{inv.customer.name}</p>}
          <p className="text-sm text-muted">{[inv.customer?.email, inv.customer?.phone].filter(Boolean).join(' · ')}</p>
          <p className="mt-2">{inv.event.title} — {inv.event.location} — {inv.event.guestCount} personnes</p>
        </section>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <caption className="sr-only">Lignes de la facture</caption>
            <thead>
              <tr className="border-b border-line text-sm text-muted">
                <th scope="col" className="py-2 pr-3 font-medium">Désignation</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Quantité</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Prix unitaire</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">TVA</th>
                <th scope="col" className="py-2 pl-3 text-right font-medium">Total HT</th>
              </tr>
            </thead>
            <tbody>
              {inv.lines.map((l, i) => (
                <tr key={i} className="border-b border-line last:border-0">
                  <td className="py-2 pr-3">{l.label}</td>
                  <td className="px-3 py-2 text-right">{formatQuantity(l.quantity)}</td>
                  <td className="px-3 py-2 text-right">{formatEuro(l.unitPrice)}</td>
                  <td className="px-3 py-2 text-right">{formatQuantity(l.vatRate)} %</td>
                  <td className="py-2 pl-3 text-right">{formatEuro(l.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <dl className="ml-auto mt-4 max-w-sm space-y-1 border-t border-rule pt-4">
          <div className="flex justify-between"><dt>Total hors TVA</dt><dd>{formatEuro(inv.totalExcl)}</dd></div>
          {inv.vat.map((v) => (
            <div key={v.rate} className="flex justify-between text-muted"><dt>TVA {formatQuantity(v.rate)} % sur {formatEuro(v.base)}</dt><dd>{formatEuro(v.vat)}</dd></div>
          ))}
          <div className="flex justify-between border-t border-line pt-2 text-xl font-medium"><dt>Total TTC</dt><dd>{formatEuro(inv.totalIncl)}</dd></div>
        </dl>
      </article>

      <div className="flex flex-col gap-3 sm:flex-row print:hidden">
        {!inv.issued && <Button variant="primary" icon={<FileCheck2 className="h-5 w-5" aria-hidden />} loading={busy} onClick={() => setConfirm(true)}>Marquer comme facturé</Button>}
        <Button icon={<Printer className="h-5 w-5" aria-hidden />} onClick={() => window.print()}>Imprimer la facture</Button>
        {inv.issued && invoiceId && (
          <a href={exportOneUrl(invoiceId)} download className="inline-flex min-h-11 items-center justify-center gap-2 rounded-ui border border-line bg-surface px-5 font-medium hover:bg-accent-soft"><Download className="h-5 w-5" aria-hidden /> Exporter en CSV</a>
        )}
      </div>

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
