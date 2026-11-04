import type { OrderValidation } from '../domain/orderValidation'
import { ApiError, api } from './http'
import type { EventRecord } from './events'

// Aperçu des contrôles avant validation (ne modifie rien).
export const getOrderChecks = (eventId: string) => api<OrderValidation>('GET', `/events/${eventId}/checks`)

// Action « Valider la commande » : le serveur exécute les contrôles. Si un contrôle bloque, on renvoie la liste des motifs.
export async function validateOrderRequest(eventId: string): Promise<{ ok: true; event: EventRecord } | { ok: false; validation: OrderValidation }> {
  try {
    return { ok: true, event: await api<EventRecord>('POST', `/events/${eventId}/validate`, {}) }
  } catch (e) {
    if (e instanceof ApiError && e.status === 422 && (e.body as OrderValidation | null)?.blockers) return { ok: false, validation: e.body as OrderValidation }
    throw e
  }
}
