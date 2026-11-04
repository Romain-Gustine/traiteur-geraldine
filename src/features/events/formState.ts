import type { EventDraft } from '../../domain/eventRules'
import type { ServiceType } from '../../domain/serviceTypes'
import type { EventInput, EventRecord } from '../../data/events'

// État du formulaire : des chaînes, comme dans les champs HTML.
export type FormState = {
  clientId: string
  eventDate: string
  startTime: string
  endTime: string
  location: string
  guestCount: string
  serviceType: string
  notes: string
  onsiteContact: string
}

export const emptyForm: FormState = {
  clientId: '',
  eventDate: '',
  startTime: '',
  endTime: '',
  location: '',
  guestCount: '',
  serviceType: '',
  notes: '',
  onsiteContact: '',
}

export const formFromEvent = (e: EventRecord): FormState => ({
  clientId: e.client?.id ?? '',
  eventDate: e.eventDate ?? '',
  startTime: e.startTime?.slice(0, 5) ?? '',
  endTime: e.endTime?.slice(0, 5) ?? '',
  location: e.location ?? '',
  guestCount: e.guestCount?.toString() ?? '',
  serviceType: e.serviceType ?? '',
  notes: e.notes ?? '',
  onsiteContact: e.onsiteContact ?? '',
})

const orNull = (s: string): string | null => (s.trim() === '' ? null : s.trim())

export function toEventInput(f: FormState): EventInput {
  const guests = parseInt(f.guestCount, 10)
  return {
    clientId: orNull(f.clientId),
    eventDate: orNull(f.eventDate),
    startTime: orNull(f.startTime),
    endTime: orNull(f.endTime),
    location: orNull(f.location),
    guestCount: Number.isFinite(guests) ? guests : null,
    serviceType: (orNull(f.serviceType) as ServiceType | null),
    notes: orNull(f.notes),
    onsiteContact: orNull(f.onsiteContact),
  }
}

// Pour les règles métier (domain/eventRules.ts).
export const toDraft = (f: FormState): EventDraft => {
  const i = toEventInput(f)
  return { clientId: i.clientId, eventDate: i.eventDate, location: i.location, guestCount: i.guestCount, serviceType: i.serviceType }
}
