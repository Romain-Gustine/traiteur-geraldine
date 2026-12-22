import { useEffect, useState } from 'react'
import { CheckCircle2, PhoneCall, Send, XCircle } from 'lucide-react'
import { addFollowUp, listFollowUps, setTracking, type EventRecord, type FollowUp } from '../../data/events'
import { ApiError } from '../../data/http'
import { formatDate, formatDayMonth, todayIso } from '../../domain/format'
import { QUOTE_STATE_LABELS, describeTracking, type StoredState } from '../../domain/quoteTracking'
import { Alert, Badge, Button, Card, Disclosure, Input, Modal, Textarea, useToast } from '../../ui'

type Dialog = 'envoye' | 'refuse' | 'relance'
const TITLES: Record<Dialog, string> = { envoye: 'Devis envoyé au client', refuse: 'Le client n’est plus intéressé', relance: 'Relance du client' }
const DONE: Record<StoredState, string> = { envoye: 'Le devis est marqué comme envoyé.', accepte: 'Le devis est accepté. Vous pouvez valider la commande.', refuse: 'Le dossier est clos.' }

// 6.7 : tunnel de vente. En prospection : relances et date de relance. Au devis : envoyé, relancé, accepté ou refusé.
export function SalesCard({ event, onChanged }: { event: EventRecord; onChanged: (e: EventRecord) => void }) {
  const toast = useToast()
  const [history, setHistory] = useState<FollowUp[]>([])
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [next, setNext] = useState('')
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { state, tracking } = event.quote
  const prospect = event.status === 'demande'
  const open = prospect || event.status === 'devis'

  useEffect(() => {
    listFollowUps(event.id).then(setHistory).catch(() => setHistory([]))
  }, [event.id, event.updatedAt, event.followUpOn])

  const ask = (d: Dialog) => {
    setNext(event.quote.defaultFollowUpOn)
    setText('')
    setError(null)
    setDialog(d)
  }
  const run = async (action: () => Promise<EventRecord>, done: string) => {
    setBusy(true)
    setError(null)
    try {
      onChanged(await action())
      toast.success(done)
      setDialog(null)
    } catch (e) {
      const m = e instanceof ApiError ? e.message : 'L’enregistrement a échoué. Réessayez.'
      if (dialog) setError(m)
      else toast.error(m)
    } finally {
      setBusy(false)
    }
  }
  const submit = () =>
    dialog === 'relance' ? run(() => addFollowUp(event.id, text.trim(), next), 'La relance est enregistrée.')
    : run(() => setTracking(event.id, { status: dialog as StoredState, followUpOn: dialog === 'envoye' ? next : undefined, reason: dialog === 'refuse' ? text.trim() : undefined }), DONE[dialog as StoredState])

  const status = prospect ? (event.followUpOn ? `Prochaine relance le ${formatDate(event.followUpOn)}.` : 'Aucune relance prévue.') : describeTracking(tracking, todayIso())
  return (
    <Card title={prospect ? 'Prospection' : 'Suivi du devis'} tone={event.followUpDue ? 'warn' : undefined}
      actions={<Badge tone={event.followUpDue ? 'warn' : state === 'accepte' ? 'ok' : 'info'}>{event.followUpDue ? 'À relancer' : prospect ? 'En prospection' : QUOTE_STATE_LABELS[state]}</Badge>}>
      <p>{status}</p>
      {open && (
        <div className="mt-4 flex flex-wrap gap-3">
          {!prospect && state === 'a_envoyer' && <Button icon={<Send className="h-5 w-5" aria-hidden />} onClick={() => ask('envoye')}>Marquer comme envoyé</Button>}
          {(prospect || state === 'envoye' || state === 'a_relancer') && <Button icon={<PhoneCall className="h-5 w-5" aria-hidden />} onClick={() => ask('relance')}>Noter une relance</Button>}
          {!prospect && state !== 'accepte' && <Button icon={<CheckCircle2 className="h-5 w-5" aria-hidden />} loading={busy && !dialog} onClick={() => void run(() => setTracking(event.id, { status: 'accepte' }), DONE.accepte)}>Accepté par le client</Button>}
          <Button variant="ghost" icon={<XCircle className="h-5 w-5" aria-hidden />} onClick={() => ask('refuse')}>{prospect ? 'Sans suite' : 'Refusé par le client'}</Button>
        </div>
      )}
      {history.length > 0 && (
        <Disclosure className="mt-4" summary={`Relances (${history.length})`}>
          <ul className="divide-y divide-line">
            {history.map((f) => <li key={f.id} className="py-2"><p className="font-semibold">{f.note}</p><p className="text-sm">{formatDate(f.at.slice(0, 10))}{f.by ? `, ${f.by}` : ''}{f.nextOn ? `. Prochaine relance le ${formatDayMonth(f.nextOn)}` : ''}</p></li>)}
          </ul>
        </Disclosure>
      )}
      <Modal open={dialog !== null} title={dialog ? TITLES[dialog] : ''} onClose={() => setDialog(null)}>
        <div className="space-y-4">
          {dialog === 'refuse' && <p>Le dossier sera clos. Il restera consultable et vous pourrez l’archiver.</p>}
          {dialog !== 'envoye' && <Textarea label={dialog === 'relance' ? 'Réponse du client' : 'Motif donné par le client'} required value={text} onChange={(e) => setText(e.target.value)} maxLength={500} />}
          {dialog !== 'refuse' && <Input label="Relancer le" type="date" min={todayIso()} value={next} onChange={(e) => setNext(e.target.value)} hint="À cette date, le dossier passe « À relancer »." />}
          {error && <Alert live tone="danger">{error}</Alert>}
          <Button variant={dialog === 'refuse' ? 'danger' : 'primary'} className="w-full" loading={busy} onClick={() => void submit()}>{dialog === 'refuse' ? 'Clore le dossier' : 'Enregistrer'}</Button>
        </div>
      </Modal>
    </Card>
  )
}
