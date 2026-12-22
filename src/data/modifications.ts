import type { Changeset, ModificationMode } from '../domain/modification'
import { ApiError, api } from './http'

export type ModificationInfo = {
  mode: ModificationMode
  daysBefore: number
  deadlineDays: number
  explanation: string
  smallGuestsMax: number
  smallMaterialMax: number
  pending: { id: string; lines: string[]; requestedBy: string; requestedAt: string }[]
  warnings: string[] // dépassement de ressources (US6-4), jamais bloquant
  forced: { justification: string; at: string; by: string } | null
}

export const getModificationInfo = (eventId: string) => api<ModificationInfo>('GET', `/events/${eventId}/modification`)

export type ModifyResult = { applied: boolean; changes: string[]; notified?: number; warnings?: string[]; requestId?: string }
export type ModifyFailure = { message: string; details: string[] }

// Applique la modification (directe) ou crée une demande en attente (au-delà de la date limite), selon la décision du serveur.
export async function modifyOrder(eventId: string, changeset: Changeset, priceOverrideReason?: string): Promise<{ ok: true; result: ModifyResult } | { ok: false; failure: ModifyFailure }> {
  try {
    return { ok: true, result: await api<ModifyResult>('POST', `/events/${eventId}/modify`, { ...changeset, ...(priceOverrideReason ? { priceOverrideReason } : {}) }) }
  } catch (e) {
    if (e instanceof ApiError && e.status === 422) return { ok: false, failure: { message: e.message, details: (e.body as { details?: string[] } | null)?.details ?? [] } }
    throw e
  }
}

export type ChangeRequest = {
  id: string
  eventId: string
  reference: string
  title: string
  eventDate: string
  requestedBy: string
  requestedAt: string
  lines: string[]
  status: 'en_attente' | 'acceptee' | 'refusee'
  decidedBy: string | null
  decidedAt: string | null
  decisionReason: string | null
  needsCeo: boolean // un prix passe sous le minimum : seul le CEO décide
  canDecide: boolean
}

export const listChangeRequests = (all = false) => api<ChangeRequest[]>('GET', `/changes${all ? '?status=toutes' : ''}`)
export const acceptChange = (id: string, priceOverrideReason?: string) => api<{ ok: true }>('POST', `/changes/${id}/accept`, priceOverrideReason ? { priceOverrideReason } : {})
export const refuseChange = (id: string, reason: string) => api<{ ok: true }>('POST', `/changes/${id}/refuse`, { reason })
