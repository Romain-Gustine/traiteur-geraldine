import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Clock3, MapPin, Navigation, Phone, Play, Printer, Square, StickyNote, Truck, Users } from 'lucide-react'
import { ApiError } from '../../data/http'
import { closeEvent, getSheet, startEvent, type Sheet } from '../../data/sheets'
import { ASSIGN_ROLE_LABELS } from '../../domain/assignments'
import { routeUrl } from '../../domain/eventTitle'
import { formatClock, formatQuantity, formatTime, formatWeekdayShort } from '../../domain/format'
import { REPORT_READERS } from '../../domain/reports'
import { Alert, Button, Card, ConfirmModal, Disclosure, StatusBadge, Tabs, buttonClass, useToast, type Tab, GoLink } from '../../ui'
import { useAuth } from '../auth/AuthContext'
import { contactText, phoneOf } from '../planning/TourList'
import { ReportSection } from '../reports/ReportSection'

type Section = 'menu' | 'equipe' | 'rapport'

function MenuList({ sheet }: { sheet: Sheet }) {
  if (sheet.menu.length === 0) return <p>Le menu n’est pas encore détaillé.</p>
  return (
    <ul className="divide-y divide-line">
      {sheet.menu.map((m, i) => <li key={i} className="flex min-h-12 items-center justify-between gap-3 py-2 text-lg"><span>{m.label}</span><span className="shrink-0 font-semibold tabular-nums">{formatQuantity(m.quantity)} {m.unit === 'personne' || m.unit === 'pièce' ? '' : m.unit === 'heure' ? 'h' : m.unit}</span></li>)}
    </ul>
  )
}

function Team({ sheet }: { sheet: Sheet }) {
  if (sheet.staff.length === 0 && sheet.vehicles.length === 0) return <p>Personne n’est encore affecté : les noms sont choisis quelques jours avant.</p>
  return (
    <>
      <ul className="divide-y divide-line">{sheet.staff.map((s, i) => <li key={i} className="flex justify-between gap-3 py-2 text-lg"><span className="font-semibold">{s.name}</span><span>{ASSIGN_ROLE_LABELS[s.role]}</span></li>)}</ul>
      {sheet.vehicles.length > 0 && <p className="mt-3 flex items-start gap-2 text-lg"><Truck className="mt-0.5 h-6 w-6 shrink-0" aria-hidden /> {sheet.vehicles.map((v) => `${v.name} (${v.plate})`).join(', ')}</p>}
    </>
  )
}

// US1 : fiche d'un événement, sans aucun prix. L'essentiel (heure, lieu, itinéraire, contact) tient sans défiler sur téléphone.
// Terrain : le reste se déplie. Bureau et maître d'hôtel : des onglets. La fiche se met à jour seule : une modification du bureau y
// apparaît sans recharger la page.
export function SheetPage() {
  const { id = '' } = useParams()
  const toast = useToast()
  const { profile } = useAuth()
  const [sheet, setSheet] = useState<Sheet | null | undefined>(undefined)
  const [confirm, setConfirm] = useState<'start' | 'close' | null>(null)
  const [busy, setBusy] = useState(false)
  const [section, setSection] = useState<Section | null>(null)

  const load = useCallback(() => getSheet(id).then(setSheet).catch(() => setSheet(null)), [id])
  useEffect(() => {
    void load()
    const timer = setInterval(() => document.visibilityState === 'visible' && void getSheet(id).then(setSheet).catch(() => undefined), 10_000)
    return () => clearInterval(timer)
  }, [id, load])

  if (sheet === undefined) return <p>Chargement…</p>
  if (sheet === null || !profile) return <p>Cette fiche est introuvable ou ne vous est pas accessible. <Link className="text-accent-ink underline" to="/">Retour à l’accueil</Link></p>

  const act = async (kind: 'start' | 'close') => {
    setConfirm(null)
    setBusy(true)
    try {
      await (kind === 'start' ? startEvent(id) : closeEvent(id))
      toast.success(kind === 'start' ? 'L’événement est démarré.' : 'L’événement est clôturé. La facture est générée.')
      await load()
      if (kind === 'start' && sheet.actions.assignedMaitreHotel) setSection('rapport')
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'L’action a échoué. Réessayez.')
    } finally {
      setBusy(false)
    }
  }

  const isField = profile.role === 'employe_terrain'
  const canSeeFull = profile.role === 'admin_ceo' || profile.role === 'commercial'
  const back = { maitre_hotel: ['/mes-evenements', 'Mes événements'], employe_terrain: ['/planning', 'Mon planning'], rh_logistique: ['/affectations', 'Affectations'], responsable_evenementiel: ['/suivi', 'Suivi des événements'], responsable_cuisine: ['/achats', 'Production et achats'], facturation: ['/a-facturer', 'Facturation'], admin_ceo: ['/dossiers', 'Dossiers'], commercial: ['/dossiers', 'Dossiers'] }[profile.role]
  const phone = phoneOf(sheet.onsiteContact)
  const day = `${formatWeekdayShort(sheet.eventDate)}/${sheet.eventDate.slice(0, 4)}`
  const running = sheet.status === 'en_cours' || sheet.status === 'cloture'
  const reads = REPORT_READERS.includes(profile.role) || profile.role === 'rh_logistique' || sheet.actions.assignedMaitreHotel
  const tabs: Tab<Section>[] = [
    { id: 'menu', label: 'Menu' },
    { id: 'equipe', label: 'Équipe' },
    ...(running && reads ? [{ id: 'rapport' as const, label: 'Rapport' }] : []),
  ]
  const active = tabs.find((t) => t.id === section)?.id ?? tabs[0].id
  const primaryAction = sheet.actions.canStart ? <Button variant="primary" className="max-md:w-full" icon={<Play className="h-5 w-5" aria-hidden />} loading={busy} onClick={() => setConfirm('start')}>Démarrer l’événement</Button>
    : sheet.actions.canClose ? <Button variant={active === 'rapport' ? 'secondary' : 'primary'} className="max-md:w-full" icon={<Square className="h-5 w-5" aria-hidden />} loading={busy} onClick={() => setConfirm('close')}>Clôturer l’événement</Button> : null

  return (
    <div className="space-y-5">
      <Link to={back[0]} className="inline-flex min-h-11 items-center gap-2 font-semibold text-accent-ink print:hidden"><ArrowLeft className="h-5 w-5" aria-hidden /> {back[1]}</Link>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1>{sheet.title}</h1>
          {!isField && <div className="mt-2 flex flex-wrap items-center gap-3"><StatusBadge status={sheet.status} /><span>{sheet.reference}</span></div>}
        </div>
        <div className="flex flex-wrap gap-3 max-md:w-full print:hidden">
          {canSeeFull && <GoLink to={`/dossiers/${sheet.id}`}>Voir le dossier complet</GoLink>}
          <Button className="max-md:hidden" icon={<Printer className="h-5 w-5" aria-hidden />} onClick={() => window.print()}>Imprimer</Button>
          {primaryAction}
        </div>
      </div>

      <Card>
        <div className="grid gap-x-8 gap-y-3 lg:grid-cols-[auto_1fr]">
          <div>
            <p className="text-lg font-semibold">{day}</p>
            <p className="flex items-center gap-2 text-3xl font-semibold tabular-nums"><Clock3 className="h-7 w-7" aria-hidden /> {formatTime(sheet.startTime)} – {formatTime(sheet.endTime)}</p>
            {!isField && <p className="mt-1">{sheet.departure.departedAt ? `Livraison partie à ${formatClock(sheet.departure.departedAt)}` : `Départ de la cuisine à ${formatTime(sheet.departure.time)}`}</p>}
            <p className="mt-1 flex items-center gap-2 text-lg"><Users className="h-6 w-6" aria-hidden /> {sheet.guestCount} personnes</p>
          </div>
          <div className="space-y-2 text-lg lg:border-l lg:border-line lg:pl-8">
            <p className="flex items-start gap-2 font-semibold"><MapPin className="mt-0.5 h-6 w-6 shrink-0" aria-hidden /> {sheet.location ?? 'Lieu à compléter'}</p>
            <p className="flex items-start gap-2"><Phone className="mt-0.5 h-6 w-6 shrink-0" aria-hidden /> {sheet.onsiteContact ? contactText(sheet.onsiteContact) : 'Contact non renseigné'}</p>
            <div className="grid grid-cols-2 gap-3 pt-1 print:hidden sm:flex">
              {sheet.location && <a href={routeUrl(sheet.location)} target="_blank" rel="noreferrer" className={buttonClass(isField ? 'primary' : 'secondary')}><Navigation className="h-5 w-5" aria-hidden /> Itinéraire</a>}
              {phone && <a href={`tel:${phone}`} className={buttonClass('secondary')}><Phone className="h-5 w-5" aria-hidden /> Appeler</a>}
            </div>
          </div>
        </div>
        {sheet.notes && <p className="mt-4 flex items-start gap-2 border-t border-line pt-3 text-lg"><StickyNote className="mt-0.5 h-6 w-6 shrink-0" aria-hidden /> {sheet.notes}</p>}
      </Card>

      {sheet.departure.note && !isField && <Alert tone="warn" title={`Livraison partie avec une ${sheet.departure.note.charAt(0).toLowerCase()}${sheet.departure.note.slice(1)}`} />}

      {isField ? (
        <>
          <Disclosure summary="Menu"><MenuList sheet={sheet} /></Disclosure>
          <Disclosure summary="Équipe"><Team sheet={sheet} /></Disclosure>
        </>
      ) : (
        <>
          <Tabs label="Sections de la fiche" value={active} onChange={setSection} tabs={tabs} />
          {/* À l'impression, le menu et l'équipe sortent toujours, quel que soit l'onglet ouvert. */}
          <div className="space-y-5">
            <Card title="Menu" className={active === 'menu' ? '' : 'hidden print:block'}><MenuList sheet={sheet} /></Card>
            <Card title="Équipe" className={active === 'equipe' ? '' : 'hidden print:block'}><Team sheet={sheet} /></Card>
            {active === 'rapport' && <ReportSection eventId={sheet.id} status={sheet.status} assignedMaitreHotel={sheet.actions.assignedMaitreHotel} />}
          </div>
        </>
      )}

      <ConfirmModal open={confirm === 'start'} title="Démarrer l’événement ?" message={`Le statut passera à « En cours ». À utiliser le jour J, à l’arrivée de l’équipe sur place.${sheet.departure.note ? ` Attention : livraison partie avec une ${sheet.departure.note.charAt(0).toLowerCase()}${sheet.departure.note.slice(1)}.` : ''}`} confirmLabel="Démarrer l’événement" onConfirm={() => void act('start')} onCancel={() => setConfirm(null)} />
      <ConfirmModal open={confirm === 'close'} title="Clôturer l’événement ?" message="Le statut passera à « Clôturé » et la facture sera générée automatiquement. Cette action ne peut pas être annulée." confirmLabel="Clôturer l’événement" onConfirm={() => void act('close')} onCancel={() => setConfirm(null)} />
    </div>
  )
}
