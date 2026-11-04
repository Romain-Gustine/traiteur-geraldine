import type { FeasibilityReport, ResourceNeeds } from '../domain/feasibility'
import { api } from './http'

export type NeedsItem = { id: string; name: string; unit: string; kind: 'materiel' | 'produit'; stock: number; quantity: number }
export type NeedsPayload = { needs: ResourceNeeds; suggestion: ResourceNeeds; stored: boolean; customized: boolean; items: NeedsItem[] }

// US4A : besoins du dossier (proposés par la règle, modifiables par le commercial).
export const getNeeds = (eventId: string) => api<NeedsPayload>('GET', `/events/${eventId}/needs`)
export const saveNeeds = (eventId: string, needs: ResourceNeeds, items: { itemId: string; quantity: number }[]) =>
  api<NeedsPayload>('PUT', `/events/${eventId}/needs`, { needs, items })

// US4A : aperçu vert / orange / rouge avant la validation.
export const getFeasibility = (eventId: string) => api<FeasibilityReport | null>('GET', `/events/${eventId}/feasibility`)
