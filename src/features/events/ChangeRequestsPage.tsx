import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, X } from 'lucide-react'
import { ApiError } from '../../data/http'
import { acceptChange, listChangeRequests, refuseChange, type ChangeRequest } from '../../data/modifications'
import { formatDateTime, formatWeekdayShort } from '../../domain/format'
import { eventPath } from '../../domain/roles'
import { Alert, Badge, Button, Card, Disclosure, EmptyState, Modal, PageHeader, Tabs, Textarea, usePaged, useToast } from '../../ui'
import { useAuth } from '../auth/AuthContext'

// US6-2 et 6.4 : modifications qui attendent un accord. Le CEO décide, ou le rôle à qui il a délégué ce droit.
export function ChangeRequestsPage() {
  const toast = useToast()
  const { profile } = useAuth()
  const [items, setItems] = useState<ChangeRequest[] | null>(null)
  const [tab, setTab] = useState<'attente' | 'traitees'>('attente')
  const [dialog, setDialog] = useState<{ c: ChangeRequest; kind: 'accept' | 'refuse' } | null>(null)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<{ message: string; details: string[] } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const load = () => listChangeRequests(true).then(setItems).catch(() => setItems([]))
  useEffect(() => {
    void load()
  }, [])

  const run = async (c: ChangeRequest, kind: 'accept' | 'refuse') => {
    setBusy(c.id)
    setError(null)
    try {
      if (kind === 'accept') await acceptChange(c.id, reason.trim() || undefined)
      else await refuseChange(c.id, reason.trim())
      toast.success(kind === 'accept' ? 'La modification est appliquée et les équipes concernées sont prévenues.' : 'La demande est refusée. Le commercial est prévenu.')
      setDialog(null)
      await load()
    } catch (e) {
      const message = e instanceof ApiError ? e.message : 'L’action a échoué. Réessayez.'
      if (dialog) setError({ message, details: e instanceof ApiError ? ((e.body as { details?: string[] } | null)?.details ?? []) : [] })
      else toast.error(message)
    } finally {
      setBusy(null)
    }
  }
  const ask = (c: ChangeRequest, kind: 'accept' | 'refuse') => {
    setReason('')
    setError(null)
    setDialog({ c, kind })
  }

  const pending = (items ?? []).filter((i) => i.status === 'en_attente')
  const done = (items ?? []).filter((i) => i.status !== 'en_attente')
  const { shown, more } = usePaged(tab === 'attente' ? pending : done, 6, tab)
  if (!profile) return null

  return (
    <div className="space-y-5">
      <PageHeader title="Demandes à décider" />
      <Tabs label="Demandes" value={tab} onChange={setTab} tabs={[{ id: 'attente', label: 'En attente', count: pending.length }, { id: 'traitees', label: 'Traitées', count: done.length }]} />
      {items === null ? <p>Chargement…</p> : shown.length === 0 ? (
        <EmptyState title={tab === 'attente' ? 'Aucune demande en attente' : 'Aucune demande traitée'} text={tab === 'attente' ? 'Une modification importante, proche de l’événement, arrive ici pour accord.' : undefined} />
      ) : tab === 'attente' ? (
        <ul className="space-y-4">
          {shown.map((c) => (
            <li key={c.id}>
              <Card tone="warn">
                <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{formatWeekdayShort(c.eventDate)} · <Link className="text-accent-ink underline underline-offset-4" to={eventPath(profile.role, c.eventId)}>{c.reference}</Link></p>
                    <h2>{c.title}</h2>
                    <ul className="mt-2 text-lg font-semibold">{c.lines.map((l) => <li key={l}>{l}</li>)}</ul>
                    <p className="mt-2 text-sm text-muted">Demandé par {c.requestedBy}, {formatDateTime(c.requestedAt)}</p>
                  </div>
                  {c.canDecide ? (
                    <div className="flex flex-col gap-3 max-sm:w-full sm:flex-row">
                      <Button icon={<X className="h-5 w-5" aria-hidden />} disabled={busy === c.id} onClick={() => ask(c, 'refuse')}>Refuser…</Button>
                      <Button icon={<Check className="h-5 w-5" aria-hidden />} loading={busy === c.id} onClick={() => (c.needsCeo ? ask(c, 'accept') : void run(c, 'accept'))}>Accepter</Button>
                    </div>
                  ) : <Badge tone="info">{c.needsCeo ? 'Prix sous le minimum : décision du CEO' : 'Décision du CEO'}</Badge>}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="space-y-3">
          {shown.map((c) => (
            <li key={c.id}>
              <Disclosure summary={<span className="flex flex-wrap items-center justify-between gap-2"><span>{c.title} · {formatWeekdayShort(c.eventDate)}</span><Badge tone={c.status === 'acceptee' ? 'ok' : 'info'}>{c.status === 'acceptee' ? 'Acceptée' : 'Refusée'}</Badge></span>}>
                <ul className="font-semibold">{c.lines.map((l) => <li key={l}>{l}</li>)}</ul>
                <p className="mt-2">Demandé par {c.requestedBy}. Décidé par {c.decidedBy ?? '—'}{c.decidedAt ? `, ${formatDateTime(c.decidedAt)}` : ''}.{c.decisionReason ? ` Motif : ${c.decisionReason}` : ''}</p>
                <Link className="mt-2 inline-flex min-h-11 items-center font-semibold text-accent-ink underline underline-offset-4" to={eventPath(profile.role, c.eventId)}>Ouvrir {c.reference}</Link>
              </Disclosure>
            </li>
          ))}
        </ul>
      )}
      {more}

      <Modal open={dialog !== null} title={dialog?.kind === 'accept' ? 'Accepter un prix sous le minimum ?' : 'Refuser la demande ?'} onClose={() => setDialog(null)}>
        {dialog && (
          <div className="space-y-4">
            <ul className="font-semibold">{dialog.c.lines.map((l) => <li key={l}>{l}</li>)}</ul>
            <Textarea label={dialog.kind === 'accept' ? 'Motif de la dérogation de prix' : 'Motif du refus'} required hint={dialog.kind === 'accept' ? 'Gardé dans l’historique avec votre nom.' : 'Transmis au commercial.'} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
            {error && <Alert live tone="danger" title={error.message}>{error.details.length > 0 && <ul>{error.details.map((d) => <li key={d}>{d}</li>)}</ul>}</Alert>}
            <Button variant={dialog.kind === 'accept' ? 'primary' : 'danger'} className="w-full" disabled={!reason.trim()} loading={busy !== null} onClick={() => void run(dialog.c, dialog.kind)}>{dialog.kind === 'accept' ? 'Accepter la modification' : 'Refuser la demande'}</Button>
          </div>
        )}
      </Modal>
    </div>
  )
}
