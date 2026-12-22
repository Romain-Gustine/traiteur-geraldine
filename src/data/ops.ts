import type { Checklist, ChecklistId } from '../domain/checklists'
import type { ProposalDomain, ProposalStatus } from '../domain/proposals'
import type { Role } from '../domain/roles'
import type { EventStatus } from '../domain/statuses'
import { api } from './http'

// 6.3, 6.5, 6.7 : suivi opérationnel d'un événement. Aucun montant dans ces réponses.
type Head = { status: ProposalStatus; validatedBy: string | null; validatedAt: string | null; canValidate: boolean }
export type StaffNeeds = { serveur: number; cuisinier: number; chauffeur: number }
export type Proposals = {
  rh: Head & { needs: StaffNeeds; suggestion: StaffNeeds }
  logistique: Head & { vehicule: number; suggestedVehicule: number; items: { id: string; name: string; unit: string; stock: number; suggested: number; quantity: number }[] }
  cuisine: Head & { readyTime: string | null; suggestedReadyTime: string | null }
}
export type Note = { id: string; text: string; author: string | null; reader: string; createdAt: string; readAt: string | null; mine: boolean }
export type Progress = { done: number; total: number }
export type EventOps = { proposals: Proposals | null; checklists: Checklist[]; warning: string | null; notes: Note[]; kitchen: Progress | null }
export type FollowedEvent = {
  id: string; reference: string; title: string; status: EventStatus; eventDate: string; startTime: string | null; endTime: string | null; location: string | null; guestCount: number | null
  proposals: Record<ProposalDomain, ProposalStatus>
  staffed: boolean
  checklists: { id: ChecklistId; done: number; total: number; complete: boolean }[]
  kitchen: Progress | null
  changesPending: number
  unreadNotes: number
}

export const listFollowed = () => api<FollowedEvent[]>('GET', '/ops/events')
export const getOps = (eventId: string) => api<EventOps>('GET', `/ops/events/${eventId}`)
export const listReaders = () => api<{ id: string; name: string; role: Role }[]>('GET', '/ops/readers')
export type ProposalBody = { needs: StaffNeeds } | { vehicule: number; items: { itemId: string; quantity: number }[] } | { readyTime: string }
export const validateProposal = (eventId: string, domain: ProposalDomain, body: ProposalBody) => api<EventOps>('POST', `/ops/events/${eventId}/proposals/${domain}`, body)
export const setCheck = (eventId: string, list: ChecklistId, key: string, checked: boolean) => api<EventOps>('POST', `/ops/events/${eventId}/checklists/${list}`, { key, checked })
export const readNote = (id: string) => api<{ ok: true }>('POST', `/ops/notes/${id}/read`, {})
