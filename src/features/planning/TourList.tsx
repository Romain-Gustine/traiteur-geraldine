import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCheck, MapPin, Navigation, Phone, Truck } from 'lucide-react'
import { markRead } from '../../data/notifications'
import { setCheck } from '../../data/ops'
import { getMyTour, type TourStop } from '../../data/planning'
import { routeUrl } from '../../domain/eventTitle'
import { formatTime } from '../../domain/format'
import { Alert, Badge, Button, Card, Disclosure, EmptyState, buttonClass, useToast } from '../../ui'
import { CheckRows } from '../ops/ChecklistCard'

// Le premier numéro de téléphone du contact devient un lien d'appel.
export const phoneOf = (contact: string | null) => contact?.match(/\+?\d[\d\s./-]{7,}\d/)?.[0].replace(/[^\d+]/g, '') ?? null

// Un numéro de téléphone ne se coupe jamais en fin de ligne.
export const contactText = (contact: string) => contact.replace(/\d[\d\s./-]{7,}\d/, (n) => n.replaceAll(' ', '\u00a0')).replace(' — ', ', ')

// Section 5 : « Ma tournée du jour ». Livraisons dans l'ordre horaire : heure, adresse, itinéraire, contact, matériel à charger.
export function TourList() {
  const toast = useToast()
  const [stops, setStops] = useState<TourStop[] | null>(null)
  const load = useCallback(() => getMyTour().then((r) => setStops(r.stops)).catch(() => {
    setStops((s) => s ?? [])
    toast.error('Impossible de charger votre tournée. Réessayez dans un instant.')
  }), [toast])
  useEffect(() => {
    void load()
  }, [load])

  const seen = (s: TourStop) => Promise.all(s.changeIds.map(markRead)).then(load).catch(() => toast.error('Réessayez dans un instant.'))
  const toggle = (id: string, key: string, checked: boolean) => setCheck(id, 'logistique', key, checked).then(load).catch(() => toast.error('La case n’a pas pu être cochée. Réessayez.'))

  if (stops === null) return <p>Chargement…</p>
  if (stops.length === 0) return <EmptyState title="Aucune livraison aujourd’hui" text="Regardez « Demain » ou « Cette semaine » pour la suite." />
  return (
    <ol className="space-y-5">
      {stops.map((s, n) => {
        const phone = phoneOf(s.contact)
        const done = s.items.filter((i) => i.checked).length
        return (
          <li key={s.eventId} className="print:break-inside-avoid">
            <Card tone={s.changes.length > 0 ? 'warn' : undefined}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-4xl font-semibold tabular-nums">{formatTime(s.startTime)}</p>
                  <h2><Link to={`/fiche/${s.eventId}`} className="inline-flex min-h-11 items-center underline underline-offset-4">{s.title}</Link></h2>
                </div>
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-xl font-semibold text-accent-contrast"><span className="sr-only">Livraison </span>{n + 1}</span>
              </div>
              <p className="mt-1 flex items-start gap-2 text-lg font-semibold"><MapPin className="mt-0.5 h-6 w-6 shrink-0" aria-hidden /> {s.location ?? 'Adresse à compléter'}</p>
              <p className="mt-1 flex items-start gap-2 text-lg"><Phone className="mt-0.5 h-6 w-6 shrink-0" aria-hidden /> {s.contact ? contactText(s.contact) : 'Contact non renseigné'}</p>
              {s.vehicles.length > 0 && <p className="mt-1 flex items-start gap-2 text-lg"><Truck className="mt-0.5 h-6 w-6 shrink-0" aria-hidden /> {s.vehicles.map((v) => `${v.name} (${v.plate})`).join(', ')}</p>}
              <div className="mt-4 grid grid-cols-2 gap-3 print:hidden sm:flex">
                {s.location && <a href={routeUrl(s.location)} target="_blank" rel="noreferrer" className={buttonClass('primary')}><Navigation className="h-6 w-6" aria-hidden /> Itinéraire</a>}
                {phone && <a href={`tel:${phone}`} className={buttonClass('secondary')}><Phone className="h-6 w-6" aria-hidden /> Appeler</a>}
              </div>
              {s.changes.length > 0 && (
                <Alert tone="warn" className="mt-4" title="Changement">
                  <ul className="text-lg font-semibold">{s.changes.map((c) => <li key={c}>{c}</li>)}</ul>
                  <Button className="mt-2 print:hidden" icon={<CheckCheck className="h-5 w-5" aria-hidden />} onClick={() => void seen(s)}>J’ai vu</Button>
                </Alert>
              )}
              {s.items.length > 0 && (
                <Disclosure className="mt-4" open={n === 0} summary={<span className="flex flex-wrap items-center justify-between gap-2">Matériel à charger <Badge tone={done === s.items.length ? 'ok' : 'info'}>{done === s.items.length ? 'Tout est chargé' : `${done} sur ${s.items.length}`}</Badge></span>}>
                  <CheckRows list={{ id: 'logistique', items: s.items, done, total: s.items.length, complete: done === s.items.length, canCheck: s.canCheck }} onToggle={(k, c) => void toggle(s.eventId, k, c)} />
                </Disclosure>
              )}
              {s.notes && <p className="mt-3">Remarque : {s.notes}</p>}
            </Card>
          </li>
        )
      })}
    </ol>
  )
}
