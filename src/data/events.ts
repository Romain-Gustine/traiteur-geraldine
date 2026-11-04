import type { ServiceType } from '../domain/serviceTypes'
import type { EventStatus } from '../domain/statuses'
import { mapClient, type Client } from './clients'
import { supabase } from './supabase'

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
}

const SELECT =
  'id, reference, status, event_date, start_time, end_time, location, guest_count, service_type, notes, updated_at, client:clients(id, last_name, first_name, company, phone, email)'

type Row = {
  id: string
  reference: string
  status: EventStatus
  event_date: string | null
  start_time: string | null
  end_time: string | null
  location: string | null
  guest_count: number | null
  service_type: ServiceType | null
  notes: string | null
  updated_at: string
  client: Parameters<typeof mapClient>[0] | null
}

const mapEvent = (r: Row): EventRecord => ({
  id: r.id,
  reference: r.reference,
  status: r.status,
  client: r.client ? mapClient(r.client) : null,
  eventDate: r.event_date,
  startTime: r.start_time,
  endTime: r.end_time,
  location: r.location,
  guestCount: r.guest_count,
  serviceType: r.service_type,
  notes: r.notes,
  updatedAt: r.updated_at,
})

const toColumns = (i: EventInput) => ({
  client_id: i.clientId,
  event_date: i.eventDate,
  start_time: i.startTime,
  end_time: i.endTime,
  location: i.location,
  guest_count: i.guestCount,
  service_type: i.serviceType,
  notes: i.notes,
})

// US12-4 : la recherche et le tri se font côté interface (domain/eventSearch.ts) sur cette liste.
export async function listEvents(): Promise<EventRecord[]> {
  const { data, error } = await supabase.from('events').select(SELECT).order('event_date', { ascending: true, nullsFirst: false })
  if (error) throw error
  return (data as unknown as Row[]).map(mapEvent)
}

export async function getEvent(id: string): Promise<EventRecord | null> {
  const { data, error } = await supabase.from('events').select(SELECT).eq('id', id).maybeSingle()
  if (error) throw error
  return data ? mapEvent(data as unknown as Row) : null
}

// US12-2 : création d'un brouillon (la référence est attribuée par la base).
export async function createEvent(input: EventInput, userId: string): Promise<EventRecord> {
  const { data, error } = await supabase
    .from('events')
    .insert({ ...toColumns(input), created_by: userId })
    .select(SELECT)
    .single()
  if (error) throw error
  return mapEvent(data as unknown as Row)
}

export async function updateEvent(id: string, input: EventInput): Promise<void> {
  const { error } = await supabase.from('events').update(toColumns(input)).eq('id', id)
  if (error) throw error
}

// US12-3 : passage Demande → Devis (la base refuse aussi si des champs obligatoires manquent).
export async function setEventStatus(id: string, status: EventStatus): Promise<void> {
  const { error } = await supabase.from('events').update({ status }).eq('id', id)
  if (error) throw error
}
