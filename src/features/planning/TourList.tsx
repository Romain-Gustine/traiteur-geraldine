import { useCallback, useEffect, useState } from 'react'
import { MapPin, Navigation, Phone, Truck, UserRound } from 'lucide-react'
import { ApiError } from '../../data/http'
import { depart } from '../../data/ops'
import { getMyTour, type TourStop } from '../../data/planning'
import { routeUrl } from '../../domain/eventTitle'
import { formatClock, formatQuantity, formatTime } from '../../domain/format'
import { Badge, Button, Card, ConfirmModal, Disclosure, EmptyState, buttonClass, useToast } from '../../ui'

// Le premier numéro de téléphone du contact devient un lien d'appel.
export const phoneOf = (contact: string | null) => contact?.match(/\+?\d[\d\s./-]{7,}\d/)?.[0].replace(/[^\d+]/g, '') ?? null

// Un numéro de téléphone ne se coupe jamais en fin de ligne.
export const contactText = (contact: string) => contact.replace(/\d[\d\s./-]{7,}\d/, (n) => n.replaceAll(' ', '\u00a0')).replace(' — ', ', ')

// 6.6 : « Ma tournée du jour ». Les livraisons dans l'ordre : quoi, où, contact, itinéraire. La prochaine est ouverte en grand, les
// suivantes tiennent en deux lignes. Ni couverts, ni détails de l'événement.
export function TourList() {
  const toast = useToast()
  const [stops, setStops] = useState<TourStop[] | null>(null)
  const [warning, setWarning] = useState<{ id: string; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => getMyTour().then((r) => setStops(r.stops)).catch(() => {
    setStops((s) => s ?? [])
    toast.error('Impossible de charger votre tournée. Réessayez dans un instant.')
  }), [toast])
  useEffect(() => {
    void load()
  }, [load])

  const leave = async (id: string, confirm = false) => {
    setBusy(true)
    try {
      const r = await depart(id, confirm)
      if (!r.ok) return setWarning({ id, text: r.warning })
      setWarning(null)
      toast.success('Bonne route. Votre départ est enregistré.')
      await load()
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Le départ n’a pas pu être enregistré. Réessayez.')
    } finally {
      setBusy(false)
    }
  }

  if (stops === null) return <p>Chargement…</p>
  if (stops.length === 0) return <EmptyState title="Aucune livraison aujourd’hui" text="Regardez « Demain » ou « Cette semaine » pour la suite." />
  const current = stops.find((s) => !s.departedAt)?.eventId ?? stops[stops.length - 1].eventId

  const details = (s: TourStop, main: boolean) => {
    const phone = phoneOf(s.contact)
    return (
      <>
        <p className="flex items-start gap-2 text-lg font-semibold"><MapPin className="mt-0.5 h-6 w-6 shrink-0" aria-hidden /> {s.location ?? 'Adresse à compléter'}</p>
        <p className="mt-1 flex items-start gap-2 text-lg"><Phone className="mt-0.5 h-6 w-6 shrink-0" aria-hidden /> {s.contact ? contactText(s.contact) : 'Contact non renseigné'}</p>
        <div className="mt-3 grid grid-cols-2 gap-3 print:hidden sm:flex">
          {s.location && <a href={routeUrl(s.location)} target="_blank" rel="noreferrer" className={buttonClass(main ? 'primary' : 'secondary')}><Navigation className="h-6 w-6" aria-hidden /> Itinéraire</a>}
          {phone && <a href={`tel:${phone}`} className={buttonClass('secondary')}><Phone className="h-6 w-6" aria-hidden /> Appeler</a>}
          {!s.departedAt && <Button className="max-sm:col-span-2" icon={<Truck className="h-6 w-6" aria-hidden />} loading={busy} onClick={() => void leave(s.eventId)}>Je pars</Button>}
        </div>
        <Disclosure className="mt-3" summary="Ce que je livre">
          {s.receiver && <p className="mb-2 flex items-center gap-2"><UserRound className="h-5 w-5" aria-hidden /> Réceptionné par {s.receiver}, maître d’hôtel</p>}
          {s.vehicles.length > 0 && <p className="mb-2 flex items-center gap-2"><Truck className="h-5 w-5" aria-hidden /> {s.vehicles.map((v) => `${v.name} (${v.plate})`).join(', ')}</p>}
          {s.dishes.length > 0 && <p><strong>Plats :</strong> {s.dishes.join(', ')}</p>}
          {s.material.length > 0 && <p className="mt-2"><strong>Matériel :</strong> {s.material.map((m) => `${formatQuantity(m.quantity)} ${m.label.toLowerCase()}`).join(', ')}</p>}
          {s.notes && <p className="mt-2"><strong>Remarque :</strong> {s.notes}</p>}
        </Disclosure>
      </>
    )
  }

  return (
    <>
      <ol className="space-y-4">
        {stops.map((s, n) => {
          const main = s.eventId === current
          const head = (
            <span className="flex items-center gap-3 sm:gap-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-lg font-semibold text-accent-contrast"><span className="sr-only">Livraison </span>{n + 1}</span>
              <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
              <span className="min-w-0">
                <span className="block text-lg font-semibold leading-tight">{s.title}</span>
                {(main || !s.departedAt) && <span className="block font-normal">Départ <strong className="tabular-nums">{formatTime(s.departure)}</strong>, arrivée avant <strong className="tabular-nums">{formatTime(s.arrival)}</strong></span>}
              </span>
              {s.departedAt && <Badge tone={s.warning ? 'warn' : 'ok'}>{`Parti à ${formatClock(s.departedAt)}`}</Badge>}
              </span>
            </span>
          )
          return (
            <li key={s.eventId} className="print:break-inside-avoid">
              {main ? <Card><div role="heading" aria-level={2} className="mb-3">{head}</div>{details(s, true)}</Card> : <Disclosure summary={head}>{details(s, false)}</Disclosure>}
            </li>
          )
        })}
      </ol>
      <ConfirmModal open={warning !== null} title="Partir avec une liste incomplète ?" message={warning ? `${warning.text}. Voyez avec la cuisine ou la logistique avant de partir.` : ''} confirmLabel="Partir quand même" danger onConfirm={() => warning && void leave(warning.id, true)} onCancel={() => setWarning(null)} />
    </>
  )
}
