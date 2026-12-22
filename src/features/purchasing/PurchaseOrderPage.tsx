import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Printer, Send } from 'lucide-react'
import { ApiError } from '../../data/http'
import { getOrder, sendOrder, type OrderDetail } from '../../data/purchasing'
import { formatDate, formatDateTime, formatQuantity } from '../../domain/format'
import { PO_STATUS_LABELS } from '../../domain/purchasing'
import { Badge, Button, ConfirmModal, PageHeader, useToast } from '../../ui'

// US9 : bon de commande fournisseur, imprimable. Quantités reprises de la liste d'achats, sans ressaisie ; aucun prix.
export function PurchaseOrderPage() {
  const { id = '' } = useParams()
  const toast = useToast()
  const [o, setO] = useState<OrderDetail | null | undefined>(undefined)
  const [confirm, setConfirm] = useState(false)

  const load = useCallback(() => getOrder(id).then(setO).catch(() => setO(null)), [id])
  useEffect(() => {
    void load()
  }, [load])

  if (o === undefined) return <p>Chargement…</p>
  if (o === null) return <p>Ce bon de commande est introuvable. <Link className="text-accent-ink underline" to="/achats">Retour aux achats</Link></p>

  const send = async () => {
    setConfirm(false)
    try {
      await sendOrder(id)
      toast.success('Le bon de commande est marqué comme envoyé.')
      await load()
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Le bon n’a pas pu être marqué comme envoyé.')
    }
  }

  return (
    <div className="space-y-5">
      <Link to="/achats" className="inline-flex min-h-11 items-center gap-2 text-accent-ink print:hidden"><ArrowLeft className="h-5 w-5" aria-hidden /> Production et achats</Link>
      <PageHeader title={`Bon de commande ${o.number}`}>
        <Badge tone={o.status === 'envoye' ? 'ok' : 'warn'}>{PO_STATUS_LABELS[o.status]}</Badge>
        <Button icon={<Printer className="h-5 w-5" aria-hidden />} onClick={() => window.print()}>Imprimer</Button>
        {o.status === 'brouillon' && <Button variant="primary" icon={<Send className="h-5 w-5" aria-hidden />} onClick={() => setConfirm(true)}>Marquer comme envoyé</Button>}
      </PageHeader>

      <article className="rounded-card border border-line bg-surface p-6 shadow-card print:border-0 print:p-0 print:shadow-none">
        <header className="flex flex-wrap justify-between gap-4 border-b border-line pb-4">
          <div>
            <p className="font-display text-3xl font-semibold">Traiteur Géraldine</p>
            <p className="text-sm">Bon de commande fournisseur, exemple fictif</p>
          </div>
          <div className="text-right">
            <p className="font-semibold">{o.number}</p>
            <p className="text-sm">Créé le {formatDateTime(o.createdAt)}</p>
            <p className="text-sm">Besoins du {formatDate(o.periodStart)} au {formatDate(o.periodEnd)}</p>
          </div>
        </header>
        <section className="py-4">
          <p className="text-sm">Fournisseur</p>
          <p className="text-xl font-semibold">{o.supplier}</p>
          {o.contact && <p>{o.contact}</p>}
        </section>
        <table className="w-full text-left">
          <caption className="sr-only">Articles commandés</caption>
          <thead><tr className="border-b-2 border-control bg-tint text-sm"><th scope="col" className="px-3 py-2 font-semibold">Article</th><th scope="col" className="px-3 py-2 text-right font-semibold">Quantité</th></tr></thead>
          <tbody>
            {o.lines.map((l) => (
              <tr key={l.name} className="border-b border-line last:border-0"><td className="px-3 py-2">{l.name}</td><td className="px-3 py-2 text-right font-semibold tabular-nums">{formatQuantity(l.quantity)} {l.unit}</td></tr>
            ))}
          </tbody>
        </table>
        {o.sentAt && <p className="mt-4 text-sm">Envoyé le {formatDateTime(o.sentAt)}</p>}
      </article>

      <ConfirmModal open={confirm} title="Marquer ce bon comme envoyé ?" message={`Le bon ${o.number} passera au statut « Envoyé » (vous l’avez transmis à ${o.supplier}).`} confirmLabel="Marquer comme envoyé" onConfirm={send} onCancel={() => setConfirm(false)} />
    </div>
  )
}
