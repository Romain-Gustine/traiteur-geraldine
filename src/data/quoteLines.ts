import type { LinePriceStatus, OverrideKind } from '../domain/pricing'
import { api } from './http'

// Dérogation de prix d'une ligne (US4B-3), telle que renvoyée aux rôles habilités (admin_ceo, commercial).
export type LineOverride = {
  status: 'demandee' | 'accordee'
  price: number
  minPriceAtDecision: number
  requestedBy: string | null
  requestedAt: string | null
  approvedBy: string | null
  approvedAt: string | null
  reason: string | null
  kind: string | null // « Cadeau au client », « Client particulier »…
  requestReason: string | null
}

export type QuoteLine = {
  id: string
  eventId: string
  productId: string
  label: string
  quantity: number
  unitPrice: number
  minPrice: number // US4B-2
  priceStatus: LinePriceStatus // calculé par le serveur avec src/domain/pricing.ts
  override: LineOverride | null
  refusal: string | null // motif du dernier refus du CEO, tant que le prix n'a pas changé
}

export type QuoteLineInput = { productId: string; label: string; quantity: number; unitPrice: number }

// US12-3 : lignes du devis d'un dossier (un seul devis par dossier).
export const listQuoteLines = (eventId: string) => api<QuoteLine[]>('GET', `/events/${eventId}/lines`)

export const addQuoteLine = (eventId: string, input: QuoteLineInput, _position: number) =>
  api<QuoteLine>('POST', `/events/${eventId}/lines`, { productId: input.productId, quantity: input.quantity, unitPrice: input.unitPrice }).then(() => undefined)

export const updateQuoteLine = (id: string, quantity: number, unitPrice: number) =>
  api<{ ok: true }>('PUT', `/events/lines/${id}`, { quantity, unitPrice }).then(() => undefined)

export const deleteQuoteLine = (id: string) => api<{ ok: true }>('DELETE', `/events/lines/${id}`).then(() => undefined)

// US4B-3 : le commercial demande une dérogation ; seul l'administrateur (CEO) l'accorde, avec un motif.
export const requestOverride = (lineId: string, kind: OverrideKind, reason: string) => api<QuoteLine>('POST', `/events/lines/${lineId}/override-request`, { kind, reason }).then(() => undefined)
export const revokeOverride = (lineId: string, reason: string) => api<QuoteLine>('POST', `/events/lines/${lineId}/override-revoke`, { reason }).then(() => undefined)
export const grantOverride = (lineId: string, reason: string) => api<QuoteLine>('POST', `/events/lines/${lineId}/override`, { reason }).then(() => undefined)
