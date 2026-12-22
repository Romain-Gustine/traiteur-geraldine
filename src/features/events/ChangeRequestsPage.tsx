import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Check, X } from 'lucide-react'
import { ApiError } from '../../data/http'
import { acceptChange, listChangeRequests, refuseChange, type ChangeRequest } from '../../data/modifications'
import { acceptOverride, listOverrides, refuseOverride, type OverrideRequest } from '../../data/overrides'
import { formatDateTime, formatEuro, formatQuantity, formatWeekdayShort } from '../../domain/format'
import { Alert, Badge, Button, Card, Disclosure, EmptyState, Modal, PageHeader, Tabs, Textarea, usePaged, useToast } from '../../ui'

type Item = { key: string; accept: (reason?: string) => Promise<unknown>; refuse: (reason: string) => Promise<unknown>; title: string; summary: ReactNode; change?: ChangeRequest; override?: OverrideRequest }
type Dialog = { item: Item; kind: 'accept' | 'refuse' }

const Dossier = ({ id, reference }: { id: string; reference: string }) => <Link className="font-semibold text-accent-ink underline underline-offset-4" to={`/dossiers/${id}`}>{reference}</Link>

function Request({ item, busy, onAccept, onRefuse }: { item: Item; busy: boolean; onAccept: () => void; onRefuse: () => void }) {
  return (
    <Card tone="warn">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1 basis-72">{item.summary}</div>
        <div className="flex gap-3 max-sm:w-full max-sm:[&>*]:flex-1">
          <Button aria-label={`Refuser : ${item.title}`} icon={<X className="h-5 w-5" aria-hidden />} disabled={busy} onClick={onRefuse}>Refuser…</Button>
          <Button aria-label={`Accepter : ${item.title}`} icon={<Check className="h-5 w-5" aria-hidden />} loading={busy} onClick={onAccept}>Accepter</Button>
        </div>
      </div>
    </Card>
  )
}

const changeItem = (c: ChangeRequest): Item => ({
  key: c.id, change: c, title: c.title, accept: (r) => acceptChange(c.id, r), refuse: (r) => refuseChange(c.id, r),
  summary: (
    <>
      <h2>{c.title}</h2>
      <p>{formatWeekdayShort(c.eventDate)} · <Dossier id={c.eventId} reference={c.reference} /></p>
      <ul className="mt-2 font-semibold">{c.lines.map((l) => <li key={l}>{l}</li>)}</ul>
      <p className="mt-2 text-sm">Demandé par {c.requestedBy}, {formatDateTime(c.requestedAt)}</p>
    </>
  ),
})
const overrideItem = (o: OverrideRequest): Item => ({
  key: o.id, override: o, title: `${o.product}, ${o.customer}`, accept: (r) => acceptOverride(o.id, r), refuse: (r) => refuseOverride(o.id, r),
  summary: (
    <>
      <h2>{o.product} pour {o.customer}</h2>
      <p>{o.kind ?? 'Dérogation de prix'} · <Dossier id={o.eventId} reference={o.reference} /></p>
      <p className="mt-2 font-semibold">{formatEuro(o.price)} au lieu de {formatEuro(o.minPrice)} minimum, × {formatQuantity(o.quantity)} : {formatEuro(o.effect)} de moins</p>
      {o.reason && <p>« {o.reason} »</p>}
      <p className="mt-2 text-sm">Demandé par {o.requestedBy ?? 'le commercial'}, {formatDateTime(o.requestedAt)}</p>
    </>
  ),
})

// 6.3 : tout ce que le CEO seul décide : dérogations de prix, et modifications demandées à moins de 24 h de l'événement.
export function ChangeRequestsPage() {
  const toast = useToast()
  const [changes, setChanges] = useState<ChangeRequest[] | null>(null)
  const [overrides, setOverrides] = useState<OverrideRequest[]>([])
  const [tab, setTab] = useState<'attente' | 'traitees'>('attente')
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<{ message: string; details: string[] } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [c, o] = await Promise.all([listChangeRequests(true).catch(() => []), listOverrides().catch(() => [])])
    setOverrides(o)
    setChanges(c)
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const run = async (item: Item, kind: 'accept' | 'refuse', text?: string) => {
    setBusy(item.key)
    setError(null)
    try {
      await (kind === 'accept' ? item.accept(text) : item.refuse(text!))
      toast.success(kind === 'refuse' ? 'La demande est refusée. Le commercial est prévenu.' : item.override ? 'La dérogation est accordée. Le commercial est prévenu.' : 'La modification est appliquée et les équipes concernées sont prévenues.')
      setDialog(null)
      await load()
    } catch (e) {
      const message = e instanceof ApiError ? e.message : 'L’action a échoué. Réessayez.'
      const details = e instanceof ApiError ? ((e.body as { details?: string[] } | null)?.details ?? []) : []
      // Une modification qui fait passer un prix sous le minimum demande un motif : la fenêtre s'ouvre pour le saisir.
      if (!dialog && kind === 'accept' && e instanceof ApiError && e.status === 422) {
        setReason('')
        setDialog({ item, kind })
      }
      if (dialog || (e instanceof ApiError && e.status === 422)) setError({ message, details })
      else toast.error(message)
    } finally {
      setBusy(null)
    }
  }
  const refuse = (item: Item) => {
    setReason('')
    setError(null)
    setDialog({ item, kind: 'refuse' })
  }

  const pending = [...overrides.map(overrideItem), ...(changes ?? []).filter((c) => c.status === 'en_attente').map(changeItem)]
  const done = (changes ?? []).filter((c) => c.status !== 'en_attente')
  const a = usePaged(pending, 6)
  const b = usePaged(done, 10)

  return (
    <div className="space-y-5">
      <PageHeader title="Demandes à décider" />
      <Tabs label="Demandes" value={tab} onChange={setTab} tabs={[{ id: 'attente', label: 'En attente', count: pending.length }, { id: 'traitees', label: 'Modifications traitées', count: done.length }]} />
      {changes === null ? <p>Chargement…</p> : tab === 'attente' ? (
        pending.length === 0 ? <EmptyState title="Aucune demande en attente" text="Les dérogations de prix et les modifications tardives arrivent ici." /> : (
          <ul className="space-y-4">{a.shown.map((i) => <li key={i.key}><Request item={i} busy={busy === i.key} onAccept={() => void run(i, 'accept')} onRefuse={() => refuse(i)} /></li>)}{a.more}</ul>
        )
      ) : done.length === 0 ? <EmptyState title="Aucune demande traitée" /> : (
        <ul className="space-y-3">
          {b.shown.map((c) => (
            <li key={c.id}>
              <Disclosure summary={<span className="flex flex-wrap items-center justify-between gap-2"><span>{c.title} · {formatWeekdayShort(c.eventDate)}</span><Badge tone={c.status === 'acceptee' ? 'ok' : 'info'}>{c.status === 'acceptee' ? 'Acceptée' : 'Refusée'}</Badge></span>}>
                <ul className="font-semibold">{c.lines.map((l) => <li key={l}>{l}</li>)}</ul>
                <p className="mt-2">Demandé par {c.requestedBy}. Décidé par {c.decidedBy ?? '—'}{c.decidedAt ? `, ${formatDateTime(c.decidedAt)}` : ''}.{c.decisionReason ? ` Motif : ${c.decisionReason}` : ''}</p>
                <p className="mt-2"><Dossier id={c.eventId} reference={c.reference} /></p>
              </Disclosure>
            </li>
          ))}
          {b.more}
        </ul>
      )}

      <Modal open={dialog !== null} title={dialog?.kind === 'accept' ? 'Accepter un prix sous le minimum ?' : 'Refuser la demande ?'} onClose={() => { setDialog(null); setError(null) }}>
        {dialog && (
          <div className="space-y-4">
            <p className="font-semibold">{dialog.item.title}</p>
            <Textarea label={dialog.kind === 'accept' ? 'Motif de la dérogation de prix' : 'Motif du refus'} required hint={dialog.kind === 'accept' ? 'Gardé dans l’historique avec votre nom.' : 'Transmis au commercial.'} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
            {error && <Alert live tone="danger" title={error.message}>{error.details.length > 0 && <ul>{error.details.map((d) => <li key={d}>{d}</li>)}</ul>}</Alert>}
            <Button variant={dialog.kind === 'accept' ? 'primary' : 'danger'} className="w-full" disabled={!reason.trim()} loading={busy !== null} onClick={() => void run(dialog.item, dialog.kind, reason.trim())}>{dialog.kind === 'accept' ? 'Accepter la modification' : 'Refuser la demande'}</Button>
          </div>
        )}
      </Modal>
    </div>
  )
}
