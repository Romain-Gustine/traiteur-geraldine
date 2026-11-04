import type { ServiceType } from '../domain/serviceTypes'
import type { EventStatus } from '../domain/statuses'
import type { Client } from './clients'
import { ApiError, api } from './http'

export type EventRecord = {
  id: string
  reference: string
  status: EventStatus
  client: Client | null
  eventDate: string | null
  startTime: string | null
  endTime: string | null
  location: string | null
  guestCount: number | null
  serviceType: ServiceType | null
  notes: string | null
  onsiteContact: string | null
  invoiceNumber: string | null // US8 : numéro de la facture émise (dossier clôturé « Facturé »)
  updatedAt: string
}

// Ce que le formulaire peut enregistrer (US12-1). Tout est facultatif : un brouillon incomplet est accepté (US12-2).
export type EventInput = {
  clientId: string | null
  eventDate: string | null
  startTime: string | null
  endTime: string | null
  location: string | null
  guestCount: number | null
  serviceType: ServiceType | null
  notes: string | null
  onsiteContact: string | null
}

// US12-4 : la recherche et le tri se font côté interface (domain/eventSearch.ts) sur cette liste.
export const listEvents = () => api<EventRecord[]>('GET', '/events')

export async function getEvent(id: string): Promise<EventRecord | null> {
  try {
    return await api<EventRecord>('GET', `/events/${id}`)
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null
    throw e
  }
}

// US12-2 : création d'un brouillon (la référence est attribuée par le serveur).
export const createEvent = (input: EventInput) => api<EventRecord>('POST', '/events', input)

export const updateEvent = (id: string, input: EventInput) => api<EventRecord>('PUT', `/events/${id}`, input).then(() => undefined)

// US12-3 : passage Demande → Devis (le serveur refuse si des champs obligatoires manquent).
export const setEventStatus = (id: string, status: EventStatus) => api<EventRecord>('POST', `/events/${id}/status`, { status }).then(() => undefined)
