import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Printer, Send } from 'lucide-react'
import { ApiError } from '../../data/http'
import { getOrder, sendOrder, type OrderDetail } from '../../data/purchasing'
import { formatDate, formatDateTime, formatQuantity } from '../../domain/format'
import { PO_STATUS_LABELS } from '../../domain/purchasing'
import { Badge, Button, ConfirmModal, useToast } from '../../ui'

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

  if (o === undefined) return <p className="text-muted">Chargement…</p>
  if (o === null) return <p>Ce bon de commande est introuvable. <Link className="text-accent underline" to="/achats">Retour aux achats</Link></p>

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
    <div className="space-y-6">
      <Link to="/achats" className="inline-flex min-h-11 items-center gap-2 text-accent print:hidden"><ArrowLeft className="h-5 w-5" aria-hidden /> Retour aux achats</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-4xl">Bon de commande {o.number}</h1>
        <Badge tone={o.status === 'envoye' ? 'ok' : 'warn'}>{PO_STATUS_LABELS[o.status]}</Badge>
      </div>

      <article className="rounded-ui border border-line bg-surface p-6 shadow-soft print:border-0 print:p-0 print:shadow-none">
        <header className="flex flex-wrap justify-between gap-4 border-b border-rule pb-4">
          <div>
            <p className="font-display text-3xl font-semibold">Traiteur Géraldine</p>
            <p className="text-sm text-muted">Bon de commande fournisseur — exemple fictif</p>
          </div>
          <div className="text-right">
            <p className="font-medium">{o.number}</p>
            <p className="text-sm text-muted">Créé le {formatDateTime(o.createdAt)}</p>
            <p className="text-sm text-muted">Besoins du {formatDate(o.periodStart)} au {formatDate(o.periodEnd)}</p>
          </div>
        </header>
        <section className="py-4">
          <p className="text-sm text-muted">Fournisseur</p>
          <p className="text-xl font-medium">{o.supplier}</p>
          {o.contact && <p className="text-muted">{o.contact}</p>}
        </section>
        <table className="w-full text-left">
          <caption className="sr-only">Articles commandés</caption>
          <thead><tr className="border-b border-line text-sm text-muted"><th scope="col" className="py-2 font-medium">Article</th><th scope="col" className="py-2 text-right font-medium">Quantité</th></tr></thead>
          <tbody>
            {o.lines.map((l) => (
              <tr key={l.name} className="border-b border-line last:border-0"><td className="py-2">{l.name}</td><td className="py-2 text-right">{formatQuantity(l.quantity)} {l.unit}</td></tr>
            ))}
          </tbody>
        </table>
        {o.sentAt && <p className="mt-4 text-sm text-muted">Envoyé le {formatDateTime(o.sentAt)}</p>}
      </article>

      <div className="flex flex-col gap-3 sm:flex-row print:hidden">
        {o.status === 'brouillon' && <Button variant="primary" icon={<Send className="h-5 w-5" aria-hidden />} onClick={() => setConfirm(true)}>Marquer comme envoyé</Button>}
        <Button icon={<Printer className="h-5 w-5" aria-hidden />} onClick={() => window.print()}>Imprimer le bon</Button>
      </div>
      <ConfirmModal open={confirm} title="Marquer ce bon comme envoyé ?" message={`Le bon ${o.number} passera au statut « Envoyé » (vous l’avez transmis à ${o.supplier}).`} confirmLabel="Marquer comme envoyé" onConfirm={send} onCancel={() => setConfirm(false)} />
    </div>
  )
}
