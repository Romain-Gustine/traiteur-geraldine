import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Archive, ArchiveRestore, ArrowLeft, ArrowRight, ClipboardCheck, ExternalLink, MapPin, Pencil, Phone, ReceiptText, UsersRound } from 'lucide-react'
import type { Client } from '../../data/clients'
import { ApiError } from '../../data/http'
import { createEvent, getEvent, setArchived, setEventStatus, updateEvent, type EventRecord } from '../../data/events'
import { getModificationInfo, type ModificationInfo } from '../../data/modifications'
import { getSheet, type Sheet } from '../../data/sheets'
import { ASSIGN_ROLE_LABELS } from '../../domain/assignments'
import { checkPrepareQuote, getMissingFields } from '../../domain/eventRules'
import { routeUrl } from '../../domain/eventTitle'
import { formatDateTime, formatTime, formatWeekdayShort, todayIso } from '../../domain/format'
import { isArchivable, isEditableInPhase1 } from '../../domain/statuses'
import { Alert, Button, Card, PageHeader, Tabs, buttonClass, useToast } from '../../ui'
import { useAuth } from '../auth/AuthContext'
import { contactText } from '../planning/TourList'
import { ReportSection } from '../reports/ReportSection'
import { ClientSection } from './ClientSection'
import { DossierStatus, clientName } from './EventsListPage'
import { emptyForm, formFromEvent, toDraft, toEventInput, type FormState } from './formState'
import { HistoryPanel } from './HistoryPanel'
import { ModifyOrderModal } from './ModifyOrderModal'
import { NeedsPanel } from './NeedsPanel'
import { nextStep } from './nextStep'
import { QuoteSection } from './QuoteSection'
import { SalesCard } from './SalesCard'
import { useQuoteLines } from './useQuoteLines'
import { ValidationModal } from './ValidationModal'

const SECTIONS = ['demande', 'devis', 'ressources', 'rapport', 'historique'] as const
type Section = (typeof SECTIONS)[number]
const LABELS: Record<Section, string> = { demande: 'Demande', devis: 'Devis', ressources: 'Ressources', rapport: 'Rapport', historique: 'Historique' }

// Écran « dossier » (US12) : une commande, cinq onglets. L'en-tête fixe dit qui, quand, où on en est et quoi faire ensuite.
// Le commercial n'a pas d'onglet « Rapport » (6.5).
export function EventFormPage() {
  const { id } = useParams()
  return id ? <Dossier key={id} id={id} /> : <NewEvent />
}

// État du formulaire de la section « Client », partagé par la création et la modification.
function useEventForm(event: EventRecord | null) {
  const [form, setForm] = useState<FormState>(emptyForm)
  const [client, setClient] = useState<Client | null>(null)
  useEffect(() => {
    if (!event) return
    setForm(formFromEvent(event))
    setClient(event.client)
  }, [event])
  const set = (k: keyof FormState) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const onClient = (c: Client | null) => {
    setClient(c)
    setForm((f) => ({ ...f, clientId: c?.id ?? '' }))
  }
  return { form, client, set, onClient }
}

function NewEvent() {
  const navigate = useNavigate()
  const toast = useToast()
  const { form, client, set, onClient } = useEventForm(null)
  const [saving, setSaving] = useState(false)
  const missing = getMissingFields(toDraft(form))
  const [asked, setAsked] = useState(false) // les champs manquants ne sont signalés qu'après « Préparer le devis »

  const save = async (quote: boolean) => {
    if (quote) {
      setAsked(true)
      const check = checkPrepareQuote('demande', toDraft(form))
      if (!check.ok) return toast.error(check.reason)
    }
    setSaving(true)
    try {
      const created = await createEvent(toEventInput(form))
      if (quote) await setEventStatus(created.id, 'devis')
      toast.success(quote ? `Le dossier ${created.reference} est créé. Composez maintenant le menu.` : `Le brouillon ${created.reference} a été enregistré.`)
      navigate(`/dossiers/${created.id}${quote ? '?section=devis' : ''}`, { replace: true })
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'L’enregistrement a échoué. Réessayez.')
    } finally {
      setSaving(false)
    }
  }
  return (
    <div className="space-y-5">
      <Link to="/dossiers" className="inline-flex min-h-11 items-center gap-2 font-semibold text-accent-ink"><ArrowLeft className="h-5 w-5" aria-hidden /> Dossiers</Link>
      <PageHeader title="Nouvelle demande" text="Un brouillon incomplet peut être enregistré et complété plus tard.">
        <Button variant="primary" icon={<ArrowRight className="h-5 w-5" aria-hidden />} loading={saving} onClick={() => void save(true)}>Préparer le devis</Button>
      </PageHeader>
      <ClientSection form={form} client={client} editable missing={asked ? missing : []} saving={saving} set={set} onClient={onClient} onSave={() => void save(false)} />
    </div>
  )
}

function Dossier({ id }: { id: string }) {
  const toast = useToast()
  const { profile } = useAuth()
  const [params, setParams] = useSearchParams()
  const [event, setEvent] = useState<EventRecord | null | undefined>(undefined)
  const [info, setInfo] = useState<ModificationInfo | null>(null)
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [version, setVersion] = useState(0) // augmente à chaque changement : toutes les sections se rechargent
  const [saving, setSaving] = useState(false)
  const [dialog, setDialog] = useState<'valider' | 'modifier' | null>(null)
  const { form, client, set, onClient } = useEventForm(event ?? null)
  const bump = useCallback(() => setVersion((v) => v + 1), [])
  const quote = useQuoteLines(id, version, bump)
  const running = event?.status === 'commande' || event?.status === 'en_cours'

  useEffect(() => {
    getEvent(id).then(setEvent).catch(() => {
      setEvent(null)
      toast.error('Impossible de charger ce dossier.')
    })
  }, [id, version, toast])
  useEffect(() => {
    if (!running) return
    getModificationInfo(id).then(setInfo).catch(() => setInfo(null))
    getSheet(id).then(setSheet).catch(() => setSheet(null))
  }, [id, running, version])

  if (event === undefined || !profile) return <p>Chargement…</p>
  if (event === null) return <p>Ce dossier est introuvable. <Link className="text-accent-ink underline" to="/dossiers">Retour à la liste</Link></p>

  const isCeo = profile.role === 'admin_ceo'
  const status = event.status
  const editable = isEditableInPhase1(status)
  const missing = status === 'demande' ? getMissingFields(toDraft(form)) : []
  const visible = SECTIONS.filter((s) => (s === 'rapport' ? isCeo && (status === 'en_cours' || status === 'cloture') : s === 'demande' || s === 'historique' || status !== 'demande'))
  const asked = params.get('section') as Section | null
  const section: Section = asked && visible.includes(asked) ? asked : status === 'demande' || status === 'refuse' ? 'demande' : 'devis'
  const go = (s: Section) => setParams({ section: s }, { replace: true })
  const onEvent = (e: EventRecord) => {
    setEvent(e)
    bump()
  }

  const save = async (): Promise<boolean> => {
    setSaving(true)
    try {
      onEvent(await updateEvent(event.id, toEventInput(form)).then(() => getEvent(event.id)) as EventRecord)
      return true
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'L’enregistrement a échoué. Réessayez.')
      return false
    } finally {
      setSaving(false)
    }
  }
  const prepareQuote = async () => {
    const check = checkPrepareQuote(status, toDraft(form))
    if (!check.ok) return toast.error(check.reason)
    if (!(await save())) return
    try {
      await setEventStatus(event.id, 'devis')
      toast.success('Le dossier est au stade Devis. Composez maintenant le menu.')
      go('devis')
      bump()
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Le passage au devis a échoué. Réessayez.')
    }
  }
  const archive = async () => {
    try {
      onEvent(await setArchived(event.id, !event.archived))
      toast.success(event.archived ? 'Le dossier est de nouveau dans la liste « En cours ».' : 'Le dossier est archivé. Il reste dans l’onglet « Archives ».')
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Le dossier n’a pas pu être archivé.')
    }
  }

  const today = todayIso()
  const primary =
    status === 'demande' ? <Button variant="primary" icon={<ArrowRight className="h-5 w-5" aria-hidden />} loading={saving} onClick={() => void prepareQuote()}>Préparer le devis</Button>
    : status === 'devis' ? <Button variant="primary" icon={<ClipboardCheck className="h-5 w-5" aria-hidden />} onClick={() => setDialog('valider')}>Valider la commande</Button>
    : running && info && info.mode !== 'refuse' ? <Button variant="primary" icon={<Pencil className="h-5 w-5" aria-hidden />} onClick={() => setDialog('modifier')}>Modifier la commande</Button>
    : status === 'cloture' && isCeo ? <Link to={`/factures/${event.id}`} className={buttonClass('primary')}><ReceiptText className="h-5 w-5" aria-hidden /> Voir la facture</Link>
    : null

  return (
    <div className="space-y-5">
      <div className="max-md:contents md:sticky md:top-0 md:z-20 md:-mx-8 md:-mt-6 md:space-y-3 md:border-b-2 md:border-line md:bg-page md:px-8 md:py-3">
        <div className="flex items-end justify-between gap-x-6 gap-y-3 max-md:mb-3 max-md:flex-wrap">
          <div className="min-w-0 flex-1 max-md:basis-full">
            <p className="flex flex-wrap items-center gap-x-3 max-md:text-base">
              <Link to="/dossiers" className="inline-flex items-center gap-1 font-semibold text-accent-ink underline underline-offset-4"><ArrowLeft className="h-5 w-5" aria-hidden /> Dossiers</Link>
              <span className="font-semibold">{event.reference}</span>
              {event.eventDate && <span>{event.eventDate === today ? 'Aujourd’hui' : `${formatWeekdayShort(event.eventDate)}/${event.eventDate.slice(0, 4)}`}{event.startTime ? ` à ${formatTime(event.startTime)}` : ''}</span>}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
              <h1 className="leading-tight">{clientName(event) || 'Client à choisir'}</h1>
              <DossierStatus e={event} />
            </div>
            <p className="mt-1 font-semibold"><span className="sr-only">Prochaine action : </span>{nextStep(event, missing, today)}</p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3 max-md:w-full">
            {isArchivable(status) && <Button icon={event.archived ? <ArchiveRestore className="h-5 w-5" aria-hidden /> : <Archive className="h-5 w-5" aria-hidden />} onClick={() => void archive()}>{event.archived ? 'Sortir des archives' : 'Archiver'}</Button>}
            <div className="max-md:flex-1 max-md:[&>*]:w-full">{primary}</div>
          </div>
        </div>
        <Tabs className="max-md:sticky max-md:top-[3.85rem] max-md:z-20 max-md:mb-4" label="Sections du dossier" value={section} onChange={go} tabs={visible.map((s) => ({ id: s, label: LABELS[s] }))} />
      </div>

      {/* Alertes du dossier : seulement ce qui demande une action. */}
      {running && info?.pending.map((p) => (
        <Alert key={p.id} tone="warn" title="Modification en attente de l’accord du CEO">
          <ul>{p.lines.map((l) => <li key={l}>{l}</li>)}</ul>
          <p className="text-sm">{p.requestedBy}, {formatDateTime(p.requestedAt)}</p>
          {isCeo && <Link className="mt-1 inline-flex min-h-11 items-center font-semibold underline underline-offset-4" to="/modifications">Accepter ou refuser</Link>}
        </Alert>
      ))}
      {running && event.departureNote && <Alert tone="warn" title={`Parti avec une ${event.departureNote.charAt(0).toLowerCase()}${event.departureNote.slice(1)}`} />}

      {section === 'demande' && (
        <>
          <ClientSection form={form} client={client} editable={editable} missing={missing} saving={saving} set={set} onClient={onClient} onSave={() => void save().then((ok) => ok && toast.success('Le brouillon a été enregistré.'))} />
          {status === 'demande' && <SalesCard event={event} onChanged={onEvent} />}
        </>
      )}

      {section === 'devis' && (
        <>
          {status === 'devis' && <SalesCard event={event} onChanged={onEvent} />}
          <QuoteSection event={event} role={profile.role} quote={quote} />
        </>
      )}

      {section === 'ressources' && (
        <>
          {running && info && info.warnings.length > 0 && (
            <Alert tone="warn" title={`Ressources insuffisantes ce jour-là${info.forced ? ' (validation forcée)' : ''}`}>
              <ul className="space-y-1">{info.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
              {info.forced && <p className="mt-2">Forcé par {info.forced.by} le {formatDateTime(info.forced.at)} : « {info.forced.justification} »</p>}
            </Alert>
          )}
          <NeedsPanel eventId={id} guestCount={event.guestCount} readOnly={status !== 'devis'} refreshKey={version} onSaved={bump} />
          {running && (
            <Card title="Équipe affectée" actions={isCeo ? <Link to={`/affectations/${id}`} className={buttonClass('secondary')}><UsersRound className="h-5 w-5" aria-hidden /> Affecter l’équipe</Link> : undefined}>
              {!sheet || sheet.staff.length === 0 ? <p>Personne pour le moment. Les noms sont choisis quelques jours avant l’événement.</p> : (
                <ul className="grid gap-x-8 sm:grid-cols-2">{sheet.staff.map((s, i) => <li key={i} className="flex justify-between gap-3 border-b border-line py-2"><span className="font-semibold">{s.name}</span><span>{ASSIGN_ROLE_LABELS[s.role]}</span></li>)}</ul>
              )}
              {sheet && sheet.vehicles.length > 0 && <p className="mt-3">Véhicules : {sheet.vehicles.map((v) => `${v.name} (${v.plate})`).join(', ')}</p>}
            </Card>
          )}
          {event.location && (
            <Card title="Livraison" actions={<a href={routeUrl(event.location)} target="_blank" rel="noreferrer" className={buttonClass('secondary')}><ExternalLink className="h-5 w-5" aria-hidden /> Itinéraire</a>}>
              <p className="flex items-start gap-2 font-semibold"><MapPin className="mt-0.5 h-5 w-5 shrink-0" aria-hidden /> {event.location}</p>
              <p className="mt-1 flex items-start gap-2"><Phone className="mt-0.5 h-5 w-5 shrink-0" aria-hidden /> {event.onsiteContact ? contactText(event.onsiteContact) : 'Contact sur place à compléter'}</p>
            </Card>
          )}
        </>
      )}

      {section === 'rapport' && <ReportSection eventId={id} status={status} />}
      {section === 'historique' && <HistoryPanel eventId={id} refreshKey={version} />}

      <ValidationModal eventId={id} open={dialog === 'valider'} onClose={() => setDialog(null)} onValidated={onEvent} />
      {dialog === 'modifier' && info && quote.lines && (
        <ModifyOrderModal event={event} info={info} lines={quote.lines} isCeo={isCeo} onClose={() => setDialog(null)} onDone={() => { setDialog(null); bump() }} />
      )}
    </div>
  )
}
