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
import { Alert, Button, Card, Disclosure, PageHeader, Tabs, buttonClass, useToast } from '../../ui'
import { useAuth } from '../auth/AuthContext'
import { ChecklistCard } from '../ops/ChecklistCard'
import { NotesList } from '../ops/NotesList'
import { ProposalCard } from '../ops/ProposalCard'
import { useOps } from '../ops/useOps'
import { contactText } from '../planning/TourList'
import { ReportSection } from '../reports/ReportSection'
import { ClientSection } from './ClientSection'
import { DossierStatus, clientName } from './EventsListPage'
import { FinanceSection } from './FinanceSection'
import { emptyForm, formFromEvent, toDraft, toEventInput, type FormState } from './formState'
import { HistoryPanel } from './HistoryPanel'
import { MenuSection } from './MenuSection'
import { ModifyOrderModal } from './ModifyOrderModal'
import { NeedsPanel } from './NeedsPanel'
import { nextStep } from './nextStep'
import { useQuoteLines } from './useQuoteLines'
import { ValidationModal } from './ValidationModal'

const SECTIONS = ['client', 'menu', 'equipe', 'materiel', 'finances', 'rapport', 'historique'] as const
type Section = (typeof SECTIONS)[number]
const LABELS: Record<Section, string> = { client: 'Client', menu: 'Menu', equipe: 'Équipe', materiel: 'Matériel et livraison', finances: 'Finances', rapport: 'Rapport', historique: 'Historique' }

// Écran « dossier » (US12, 6.1) : tout ce qui concerne une commande est ici, découpé en sections toujours accessibles en haut.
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
      navigate(`/dossiers/${created.id}${quote ? '?section=menu' : ''}`, { replace: true })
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
  const { ops, setOps, reload: reloadOps } = useOps(event && event.status !== 'demande' && event.status !== 'refuse' ? id : undefined, version)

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
  const visible = SECTIONS.filter((s) => (s === 'rapport' ? status === 'en_cours' || status === 'cloture' : s === 'client' || s === 'historique' || status !== 'demande'))
  const asked = params.get('section') as Section | null
  const section: Section = asked && visible.includes(asked) ? asked : status === 'demande' || status === 'refuse' ? 'client' : 'menu'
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
      go('menu')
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
    : status === 'cloture' && isCeo ? <Link to={`/factures/${event.id}`} className={buttonClass(event.invoiceNumber ? 'secondary' : 'primary')}><ReceiptText className="h-5 w-5" aria-hidden /> {event.invoiceNumber ? 'Voir la facture' : 'Facturer'}</Link>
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
              <h1 className="text-[2rem]">{clientName(event) || 'Client à choisir'}</h1>
              <DossierStatus e={event} />
            </div>
            <p className="mt-1 font-semibold"><span className="sr-only">Prochaine action : </span>{nextStep(event, missing, today)}</p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3 max-md:w-full">
            {isArchivable(status) && <Button icon={event.archived ? <ArchiveRestore className="h-5 w-5" aria-hidden /> : <Archive className="h-5 w-5" aria-hidden />} onClick={() => void archive()}>{event.archived ? 'Sortir des archives' : 'Archiver'}</Button>}
            <div className="max-md:flex-1 max-md:[&>*]:w-full">{primary}</div>
          </div>
        </div>
        <Tabs className="max-md:sticky max-md:top-[3.85rem] max-md:z-20" label="Sections du dossier" value={section} onChange={go} tabs={visible.map((s) => ({ id: s, label: LABELS[s] }))} />
      </div>

      {/* Alertes du dossier : seulement ce qui demande une action. */}
      {ops && <NotesList unreadOnly notes={ops.notes} onChange={() => void reloadOps()} />}
      {running && info?.pending.map((p) => (
        <Alert key={p.id} tone="warn" title="Demande de modification en attente d’accord">
          <ul>{p.lines.map((l) => <li key={l}>{l}</li>)}</ul>
          <p className="text-sm">{p.requestedBy}, {formatDateTime(p.requestedAt)}</p>
          {isCeo && <Link className="mt-1 inline-flex min-h-11 items-center font-semibold underline underline-offset-4" to="/modifications">Accepter ou refuser</Link>}
        </Alert>
      ))}
      {running && ops?.warning && <Alert tone="warn" title={ops.warning}>{section !== 'materiel' && <button type="button" className="min-h-11 font-semibold underline underline-offset-4" onClick={() => go('materiel')}>Ouvrir les contrôles</button>}</Alert>}
      {running && info && info.warnings.length > 0 && (
        <Disclosure summary={<span>Ressources insuffisantes ce jour-là{info.forced ? ', validation forcée' : ''}</span>}>
          <ul className="space-y-1">{info.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
          {info.forced && <p className="mt-2">Validation forcée par {info.forced.by} le {formatDateTime(info.forced.at)} : « {info.forced.justification} »</p>}
        </Disclosure>
      )}

      {section === 'client' && <ClientSection form={form} client={client} editable={editable} missing={missing} saving={saving} set={set} onClient={onClient} onSave={() => void save().then((ok) => ok && toast.success('Le brouillon a été enregistré.'))} />}

      {section === 'menu' && (
        <>
          <MenuSection eventId={id} guestCount={event.guestCount} readOnly={status !== 'devis'} quote={quote} />
          {running && ops?.proposals && <ProposalCard eventId={id} domain="cuisine" proposals={ops.proposals} guestCount={event.guestCount} onChange={setOps} />}
        </>
      )}

      {section === 'equipe' && (
        <>
          {running && ops?.proposals?.rh.canValidate ? <ProposalCard eventId={id} domain="rh" proposals={ops.proposals} guestCount={event.guestCount} onChange={setOps} />
            : <NeedsPanel part="equipe" eventId={id} guestCount={event.guestCount} readOnly={status !== 'devis' && status !== 'commande'} refreshKey={version} onSaved={bump} />}
          {running && (
            <Card title="Personnes affectées" actions={isCeo ? <Link to={`/affectations/${id}`} className={buttonClass('secondary')}><UsersRound className="h-5 w-5" aria-hidden /> Affecter l’équipe</Link> : undefined}>
              {!sheet || sheet.staff.length === 0 ? <p>Personne pour le moment. Les noms sont choisis quelques jours avant l’événement.</p> : (
                <ul className="grid gap-x-8 sm:grid-cols-2">{sheet.staff.map((s, i) => <li key={i} className="flex justify-between gap-3 border-b border-line py-2"><span className="font-semibold">{s.name}</span><span>{ASSIGN_ROLE_LABELS[s.role]}</span></li>)}</ul>
              )}
            </Card>
          )}
        </>
      )}

      {section === 'materiel' && (
        <>
          <Card title="Livraison">
            <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-center">
              <div className="space-y-2 text-lg">
                <p className="flex items-start gap-2 font-semibold"><MapPin className="mt-0.5 h-6 w-6 shrink-0" aria-hidden /> {event.location ?? 'Lieu à compléter'}</p>
                <p className="flex items-start gap-2"><Phone className="mt-0.5 h-6 w-6 shrink-0" aria-hidden /> {event.onsiteContact ? contactText(event.onsiteContact) : 'Contact sur place à compléter'}</p>
                {sheet && sheet.vehicles.length > 0 && <p>Véhicules affectés : {sheet.vehicles.map((v) => `${v.name} (${v.plate})`).join(', ')}</p>}
              </div>
              {event.location && <a href={routeUrl(event.location)} target="_blank" rel="noreferrer" className={buttonClass('secondary')}><ExternalLink className="h-5 w-5" aria-hidden /> Itinéraire</a>}
            </div>
          </Card>
          {running && ops?.proposals?.logistique.canValidate ? <ProposalCard eventId={id} domain="logistique" proposals={ops.proposals} guestCount={event.guestCount} onChange={setOps} />
            : <NeedsPanel part="materiel" eventId={id} guestCount={event.guestCount} readOnly={status !== 'devis' && status !== 'commande'} refreshKey={version} onSaved={bump} />}
          {running && ops && <div className="grid items-start gap-5 xl:grid-cols-2">{ops.checklists.map((l) => <ChecklistCard key={l.id} eventId={id} list={l} onChange={setOps} />)}</div>}
        </>
      )}

      {section === 'finances' && <FinanceSection event={event} role={profile.role} quote={quote} refreshKey={version} onEvent={onEvent} />}
      {section === 'rapport' && <ReportSection eventId={id} status={status} />}
      {section === 'historique' && (
        <>
          {ops && ops.notes.some((n) => n.readAt) && <NotesList notes={ops.notes.filter((n) => n.readAt)} onChange={() => void reloadOps()} />}
          <HistoryPanel eventId={id} refreshKey={version} />
        </>
      )}

      <ValidationModal eventId={id} open={dialog === 'valider'} onClose={() => setDialog(null)} onValidated={onEvent} />
      {dialog === 'modifier' && info && quote.lines && (
        <ModifyOrderModal event={event} info={info} lines={quote.lines} isCeo={isCeo} onClose={() => setDialog(null)} onDone={() => { setDialog(null); bump() }} />
      )}
    </div>
  )
}
