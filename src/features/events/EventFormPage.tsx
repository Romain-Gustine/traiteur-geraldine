import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, CircleAlert } from 'lucide-react'
import type { Client } from '../../data/clients'
import { ApiError } from '../../data/http'
import { createEvent, getEvent, setEventStatus, updateEvent, type EventRecord } from '../../data/events'
import { checkPrepareQuote, getMissingFields, REQUIRED_FIELD_LABELS, type RequiredField } from '../../domain/eventRules'
import { formatDate, formatTime } from '../../domain/format'
import { SERVICE_TYPES, SERVICE_TYPE_LABELS } from '../../domain/serviceTypes'
import { isEditableInPhase1, STATUS_LABELS } from '../../domain/statuses'
import { Badge, Button, Card, Input, Select, StatusBadge, Textarea, useToast } from '../../ui'
import { useAuth } from '../auth/AuthContext'
import { ClientPicker } from './ClientPicker'
import { emptyForm, formFromEvent, toDraft, toEventInput, type FormState } from './formState'
import { HistoryPanel } from './HistoryPanel'
import { ModifyOrderPanel } from './ModifyOrderPanel'
import { NeedsPanel } from './NeedsPanel'
import { ReportSection } from '../reports/ReportSection'
import { QuotePanel } from './QuotePanel'
import { ValidationPanel } from './ValidationPanel'

// US12-1, US12-2, US12-3 : fiche dossier (création et modification).
export function EventFormPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { profile } = useAuth()

  const [event, setEvent] = useState<EventRecord | null>(null)
  const [client, setClient] = useState<Client | null>(null)
  const [form, setForm] = useState<FormState>(emptyForm)
  const [loading, setLoading] = useState(Boolean(id))
  const [saving, setSaving] = useState(false)
  const [historyKey, setHistoryKey] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    getEvent(id)
      .then((e) => {
        setEvent(e)
        if (e) {
          setForm(formFromEvent(e))
          setClient(e.client)
        }
      })
      .catch(() => toast.error('Impossible de charger ce dossier.'))
      .finally(() => setLoading(false))
  }, [id, toast])

  // Recharge le dossier après une modification de commande (US6) : horaires, lieu et nombre de personnes à jour partout.
  const reload = async () => {
    if (!id) return
    const fresh = await getEvent(id)
    setEvent(fresh)
    if (fresh) setForm(formFromEvent(fresh))
    setHistoryKey((k) => k + 1)
  }

  const set = (k: keyof FormState) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const status = event?.status ?? 'demande'
  const editable = isEditableInPhase1(status)
  // US12-2 : champs obligatoires manquants (listés en tête de fiche et marqués), sans bloquer l'enregistrement.
  const missing = status === 'demande' ? getMissingFields(toDraft(form)) : []
  const isMissing = (f: RequiredField) => missing.includes(f)

  const save = async (): Promise<EventRecord | null> => {
    if (!profile) return null
    setSaving(true)
    try {
      const input = toEventInput(form)
      if (event) {
        await updateEvent(event.id, input)
        const fresh = await getEvent(event.id)
        setEvent(fresh)
        setHistoryKey((k) => k + 1)
        return fresh
      }
      const created = await createEvent(input)
      toast.success(`Le brouillon ${created.reference} a été enregistré.`)
      navigate(`/dossiers/${created.id}`, { replace: true })
      return created
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'L’enregistrement a échoué. Réessayez.')
      return null
    } finally {
      setSaving(false)
    }
  }

  const onSaveDraft = async () => {
    const saved = await save()
    if (saved && event) toast.success('Le brouillon a été enregistré.')
  }

  // US12-3 : « Préparer le devis » = Demande → Devis si tout est complet.
  const onPrepareQuote = async () => {
    const check = checkPrepareQuote(status, toDraft(form))
    if (!check.ok) {
      setNotice(check.reason)
      return
    }
    setNotice(null)
    const saved = await save()
    if (!saved) return
    try {
      await setEventStatus(saved.id, 'devis')
      toast.success('Le dossier est passé au statut Devis. Vous pouvez ajouter les lignes.')
      if (!event) navigate(`/dossiers/${saved.id}`, { replace: true })
      setEvent(await getEvent(saved.id))
      setHistoryKey((k) => k + 1)
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Le passage au devis a échoué. Réessayez.')
    }
  }

  if (loading) return <p className="text-muted">Chargement…</p>
  if (id && !event) return <p>Ce dossier est introuvable. <Link className="text-accent underline" to="/dossiers">Retour à la liste</Link></p>

  return (
    <div className="space-y-6">
      <Link to="/dossiers" className="inline-flex min-h-11 items-center gap-2 text-accent"><ArrowLeft className="h-5 w-5" aria-hidden /> Retour à la liste des dossiers</Link>

      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-4xl">{event ? event.reference : 'Nouvelle demande'}</h1>
        {event && <StatusBadge status={event.status} />}
        {event?.invoiceNumber && <Badge tone="ok">{`Facturé (${event.invoiceNumber})`}</Badge>}
      </div>

      {missing.length > 0 && (
        <div role="status" className="rounded-ui border border-warn bg-warn-bg p-4 text-warn">
          <p className="flex items-center gap-2 font-medium"><CircleAlert className="h-5 w-5" aria-hidden /> Il manque encore des informations pour préparer le devis :</p>
          <ul className="ml-7 mt-2 list-disc">
            {missing.map((f) => <li key={f}>{REQUIRED_FIELD_LABELS[f]}</li>)}
          </ul>
          <p className="mt-2 text-sm">Vous pouvez tout de même enregistrer ce brouillon et le compléter plus tard.</p>
        </div>
      )}
      {notice && <p role="alert" className="rounded-ui border border-danger bg-danger-bg px-4 py-3 text-danger">{notice}</p>}

      {!editable && (
        <p className="rounded-ui border border-line bg-surface px-4 py-3 text-muted">
          Ce dossier est au statut « {STATUS_LABELS[status]} » : les informations ci-dessous sont en lecture seule.{status === 'commande' ? ' Utilisez « Modifier la commande » plus bas pour les changer.' : ''}
        </p>
      )}

      <Card title="Demande du client">
        <fieldset disabled={!editable} className="space-y-6">
          <div className="space-y-1">
            <p className="text-sm font-medium">Client <span className="font-normal text-muted">(obligatoire)</span></p>
            <ClientPicker
              selected={client}
              missing={isMissing('clientId')}
              disabled={!editable}
              onSelect={(c) => {
                setClient(c)
                setForm((f) => ({ ...f, clientId: c?.id ?? '' }))
              }}
            />
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            <Input label="Date souhaitée" required type="date" value={form.eventDate} onChange={set('eventDate')} missing={isMissing('eventDate')} />
            <Input label="Heure de début" type="time" value={form.startTime} onChange={set('startTime')} hint="Facultatif pour le devis, obligatoire pour valider la commande" />
            <Input label="Heure de fin" type="time" value={form.endTime} onChange={set('endTime')} hint="Facultatif pour le devis, obligatoire pour valider la commande" />
          </div>

          <Input label="Lieu (adresse)" required value={form.location} onChange={set('location')} missing={isMissing('location')} placeholder="Rue, numéro, code postal, commune" />

          <div className="grid gap-5 md:grid-cols-2">
            <Input label="Nombre estimé de personnes" required inputMode="numeric" value={form.guestCount} onChange={set('guestCount')} missing={isMissing('guestCount')} />
            <Select label="Type de prestation" required value={form.serviceType} onChange={set('serviceType')} missing={isMissing('serviceType')}>
              <option value="">Choisir…</option>
              {SERVICE_TYPES.map((t) => <option key={t} value={t}>{SERVICE_TYPE_LABELS[t]}</option>)}
            </Select>
          </div>

          <Input label="Contact sur place" value={form.onsiteContact} onChange={set('onsiteContact')} hint="Nom et téléphone de la personne présente le jour J (affiché sur la fiche du terrain)" />
          <Textarea label="Remarques" hint="Allergies, contraintes d’accès, souhaits particuliers…" value={form.notes} onChange={set('notes')} />
        </fieldset>

        {editable && (
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            {/* Un seul bouton principal par écran : au stade Devis, c'est « Valider la commande ». */}
            <Button variant={status === 'demande' ? 'primary' : 'secondary'} loading={saving} onClick={onSaveDraft}>Enregistrer le brouillon</Button>
            {status === 'demande' && <Button loading={saving} onClick={onPrepareQuote}>Préparer le devis</Button>}
          </div>
        )}
      </Card>

      {event && event.status !== 'demande' && (
        <>
          <Card title="Récapitulatif repris dans le devis">
            <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
              <Row label="Client" value={client ? `${client.firstName} ${client.lastName}${client.company ? ` — ${client.company}` : ''}` : '—'} />
              <Row label="Date" value={`${formatDate(event.eventDate)} ${event.startTime ? `· ${formatTime(event.startTime)}` : ''}`} />
              <Row label="Lieu" value={event.location ?? '—'} />
              <Row label="Personnes" value={String(event.guestCount ?? '—')} />
              <Row label="Prestation" value={event.serviceType ? SERVICE_TYPE_LABELS[event.serviceType] : '—'} />
            </dl>
          </Card>
          <QuotePanel eventId={event.id} guestCount={event.guestCount} readOnly={event.status !== 'devis'} onChanged={() => setHistoryKey((k) => k + 1)} />
          {event.status === 'commande' && <ModifyOrderPanel event={event} refreshKey={historyKey} onChanged={reload} />}
          <NeedsPanel eventId={event.id} guestCount={event.guestCount} readOnly={event.status !== 'devis' && event.status !== 'commande'} refreshKey={historyKey} onSaved={() => setHistoryKey((k) => k + 1)} />
          {event.status === 'devis' && (
            <ValidationPanel
              eventId={event.id}
              refreshKey={historyKey}
              onValidated={(e) => {
                setEvent(e)
                setHistoryKey((k) => k + 1)
              }}
            />
          )}
        </>
      )}

      {event && (event.status === 'en_cours' || event.status === 'cloture') && <ReportSection eventId={event.id} status={event.status} />}

      {event && <HistoryPanel eventId={event.id} refreshKey={historyKey} />}
    </div>
  )
}

const Row = ({ label, value }: { label: string; value: string }) => (
  <div>
    <dt className="text-sm text-muted">{label}</dt>
    <dd className="font-medium">{value}</dd>
  </div>
)
