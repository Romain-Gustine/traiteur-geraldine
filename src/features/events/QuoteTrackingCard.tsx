import { useState } from 'react'
import { CheckCircle2, Send, XCircle } from 'lucide-react'
import { setTracking, type EventRecord } from '../../data/events'
import { ApiError } from '../../data/http'
import type { StoredState } from '../../domain/quoteTracking'
import { QUOTE_STATE_LABELS, describeTracking } from '../../domain/quoteTracking'
import { todayIso } from '../../domain/format'
import { Alert, Badge, Button, Card, Input, Modal, Textarea, useToast, type Tone } from '../../ui'

const TONE: Record<string, Tone> = { a_envoyer: 'info', envoye: 'info', a_relancer: 'warn', accepte: 'ok', refuse: 'info' }

// 6.6 : suivi du devis. Envoyé (avec une date de relance), Accepté, Refusé. « À relancer » se calcule tout seul.
export function QuoteTrackingCard({ event, onChanged }: { event: EventRecord; onChanged: (e: EventRecord) => void }) {
  const toast = useToast()
  const [dialog, setDialog] = useState<'envoye' | 'refuse' | null>(null)
  const [follow, setFollow] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { state, tracking } = event.quote
  const open = event.status === 'devis'

  const send = async (status: StoredState) => {
    setBusy(true)
    setError(null)
    try {
      onChanged(await setTracking(event.id, { status, followUpOn: status === 'envoye' ? follow : undefined, reason: status === 'refuse' ? reason : undefined }))
      toast.success(status === 'envoye' ? 'Le devis est marqué comme envoyé.' : status === 'accepte' ? 'Le devis est accepté. Vous pouvez valider la commande.' : 'Le devis est refusé : le dossier est clos.')
      setDialog(null)
    } catch (e) {
      const m = e instanceof ApiError ? e.message : 'Le suivi n’a pas pu être enregistré. Réessayez.'
      if (dialog) setError(m)
      else toast.error(m)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Suivi du devis" tone={open && state === 'a_relancer' ? 'warn' : undefined} actions={<Badge tone={TONE[state]}>{QUOTE_STATE_LABELS[state]}</Badge>}>
      <p className="text-lg">{describeTracking(tracking, todayIso())}</p>
      {open && (
        <div className="mt-4 flex flex-wrap gap-3">
          <Button icon={<Send className="h-5 w-5" aria-hidden />} onClick={() => { setFollow(event.quote.defaultFollowUpOn); setDialog('envoye') }}>{state === 'a_envoyer' ? 'Marquer comme envoyé' : 'Client relancé'}</Button>
          {state !== 'accepte' && <Button icon={<CheckCircle2 className="h-5 w-5" aria-hidden />} loading={busy && !dialog} onClick={() => void send('accepte')}>Accepté par le client</Button>}
          <Button icon={<XCircle className="h-5 w-5" aria-hidden />} onClick={() => setDialog('refuse')}>Refusé par le client</Button>
        </div>
      )}
      <Modal open={dialog === 'envoye'} title={state === 'a_envoyer' ? 'Devis envoyé au client' : 'Client relancé'} onClose={() => setDialog(null)}>
        <div className="space-y-4">
          <Input label="Me rappeler de relancer le" type="date" min={todayIso()} value={follow} onChange={(e) => setFollow(e.target.value)} hint="Sans réponse à cette date, le devis passe « À relancer »." />
          {error && <Alert live tone="danger">{error}</Alert>}
          <Button variant="primary" className="w-full" loading={busy} onClick={() => void send('envoye')}>Enregistrer</Button>
        </div>
      </Modal>
      <Modal open={dialog === 'refuse'} title="Le client refuse le devis" onClose={() => setDialog(null)}>
        <div className="space-y-4">
          <p>Le dossier sera clos. Il restera consultable et vous pourrez l’archiver.</p>
          <Textarea label="Motif donné par le client" required value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
          {error && <Alert live tone="danger">{error}</Alert>}
          <Button variant="danger" className="w-full" loading={busy} onClick={() => void send('refuse')}>Clore le dossier</Button>
        </div>
      </Modal>
    </Card>
  )
}
