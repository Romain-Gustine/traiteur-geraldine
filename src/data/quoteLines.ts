import { api } from './http'

export type QuoteLine = {
  id: string
  eventId: string
  productId: string
  label: string
  quantity: number
  unitPrice: number
}

export type QuoteLineInput = { productId: string; label: string; quantity: number; unitPrice: number }

// US12-3 : lignes du devis d'un dossier (un seul devis par dossier).
export const listQuoteLines = (eventId: string) => api<QuoteLine[]>('GET', `/events/${eventId}/lines`)

export const addQuoteLine = (eventId: string, input: QuoteLineInput, _position: number) =>
  api<QuoteLine>('POST', `/events/${eventId}/lines`, { productId: input.productId, quantity: input.quantity, unitPrice: input.unitPrice }).then(() => undefined)

export const updateQuoteLine = (id: string, quantity: number, unitPrice: number) =>
  api<{ ok: true }>('PUT', `/events/lines/${id}`, { quantity, unitPrice }).then(() => undefined)

export const deleteQuoteLine = (id: string) => api<{ ok: true }>('DELETE', `/events/lines/${id}`).then(() => undefined)
