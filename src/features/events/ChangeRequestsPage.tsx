import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, X } from 'lucide-react'
import { ApiError } from '../../data/http'
import { acceptChange, listChangeRequests, refuseChange, type ChangeRequest } from '../../data/modifications'
import { formatDate, formatDateTime } from '../../domain/format'
import { Badge, Button, Card, EmptyState, Input, useToast } from '../../ui'
import { useAuth } from '../auth/AuthContext'

// US6-2 : demandes de modification au-delà de la date limite. L'administrateur accepte (la modification s'applique)
// ou refuse (motif obligatoire, transmis au commercial).
export function ChangeRequestsPage() {
  const toast = useToast()
  const { profile } = useAuth()
  const [items, setItems] = useState<ChangeRequest[] | null>(null)
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)

  const load = () => listChangeRequests(true).then(setItems).catch(() => setItems([]))
  useEffect(() => {
    void load()
  }, [])

  const run = async (id: string, kind: 'accept' | 'refuse') => {
    setBusy(id)
    try {
      if (kind === 'accept') await acceptChange(id)
      else await refuseChange(id, reasons[id] ?? '')
      toast.success(kind === 'accept' ? 'La modification est appliquée et les personnes concernées sont prévenues.' : 'La demande est refusée : le commercial est prévenu.')
      await load()
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'L’action a échoué. Réessayez.')
    } finally {
      setBusy(null)
    }
  }

  const pending = (items ?? []).filter((i) => i.status === 'en_attente')
  const done = (items ?? []).filter((i) => i.status !== 'en_attente')
  const isAdmin = profile?.role === 'admin_ceo'

  return (
    <div className="space-y-6">
      <h1 className="text-4xl">Demandes de modification</h1>
      {items === null ? (
        <p className="text-muted">Chargement…</p>
      ) : pending.length === 0 ? (
        <EmptyState title="Aucune demande en attente" text="Les demandes de modification faites à moins de 7 jours d’un événement apparaissent ici." />
      ) : (
        <ul className="space-y-4">
          {pending.map((c) => (
            <li key={c.id}>
              <Card>
                <p className="text-sm text-muted">{c.requestedBy} · {formatDateTime(c.requestedAt)}</p>
                <h2 className="text-2xl"><Link className="text-accent underline" to={`/dossiers/${c.eventId}`}>{c.reference}</Link> · {c.title}</h2>
                <p className="text-muted">Événement le {formatDate(c.eventDate)}</p>
                <ul className="mt-3 list-disc pl-5 text-lg">{c.lines.map((l) => <li key={l}>{l}</li>)}</ul>
                {isAdmin && (
                  <div className="mt-4 grid gap-3 md:grid-cols-[1fr_auto_auto] md:items-end">
                    <Input label="Motif (obligatoire pour refuser)" value={reasons[c.id] ?? ''} onChange={(e) => setReasons((m) => ({ ...m, [c.id]: e.target.value }))} />
                    <Button variant="primary" icon={<Check className="h-5 w-5" aria-hidden />} loading={busy === c.id} onClick={() => run(c.id, 'accept')}>Accepter la modification</Button>
                    <Button icon={<X className="h-5 w-5" aria-hidden />} disabled={busy === c.id || !(reasons[c.id] ?? '').trim()} onClick={() => run(c.id, 'refuse')}>Refuser</Button>
                  </div>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}

      {done.length > 0 && (
        <section>
          <h2 className="mb-3 text-2xl">Demandes traitées</h2>
          <ul className="space-y-3">
            {done.map((c) => (
              <li key={c.id}>
                <Card className="bg-page">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium"><Link className="text-accent underline" to={`/dossiers/${c.eventId}`}>{c.reference}</Link> · {c.title}</p>
                    {c.status === 'acceptee' ? <Badge tone="ok">Acceptée</Badge> : <Badge tone="danger">Refusée</Badge>}
                  </div>
                  <p className="text-sm text-muted">Demandée par {c.requestedBy} · décidée par {c.decidedBy} le {c.decidedAt ? formatDateTime(c.decidedAt) : ''}{c.decisionReason ? ` — motif : ${c.decisionReason}` : ''}</p>
                  <ul className="mt-1 list-disc pl-5">{c.lines.map((l) => <li key={l}>{l}</li>)}</ul>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
