import type { Checklist, ChecklistId } from '../domain/checklists'
import type { MaterialLine } from '../domain/material'
import type { EventStatus } from '../domain/statuses'
import { ApiError, api } from './http'

// 6.5 et 6.8 : suivi des événements, départs et matériel. Aucun montant dans ces réponses.
type Brief = {
  id: string; reference: string; title: string; status: EventStatus; eventDate: string; startTime: string | null; endTime: string | null; location: string | null
  departure: string | null; departedAt: string | null; departedBy: string | null; departureNote: string | null
}
export type FollowedEvent = Brief & { guestCount: number | null; missing: string; maitreHotel: string | null; checklists: Pick<Checklist, 'id' | 'done' | 'total' | 'complete'>[]; changesPending: number }
export type Departure = Brief & { checklists: Checklist[]; warning: string | null; canDepart: boolean }

export const listFollowed = () => api<FollowedEvent[]>('GET', '/ops/events')
export const listDepartures = (day?: string) => api<{ day: string; today: string; departures: Departure[] }>('GET', `/ops/departures${day ? `?day=${day}` : ''}`)
export const setCheck = (eventId: string, list: ChecklistId, key: string, checked: boolean) => api<Departure>('POST', `/ops/events/${eventId}/checklists/${list}`, { key, checked })

// Départ avec une liste incomplète : le serveur répond 409 avec l'avertissement, à confirmer par l'utilisateur.
export async function depart(eventId: string, confirm = false): Promise<{ ok: true } | { ok: false; warning: string }> {
  try {
    await api('POST', `/ops/events/${eventId}/depart`, { confirm })
    return { ok: true }
  } catch (e) {
    const w = e instanceof ApiError ? (e.body as { warning?: string } | null)?.warning : undefined
    if (w) return { ok: false, warning: w }
    throw e
  }
}
export type MaterialPlan = { today: string; days: { day: string; items: MaterialLine[] }[] }
export const getMaterial = () => api<MaterialPlan>('GET', '/ops/material')
