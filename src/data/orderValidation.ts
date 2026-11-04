import type { OrderValidation } from '../domain/orderValidation'
import { ApiError, api } from './http'
import type { EventRecord } from './events'

// Résultat des contrôles ; `onlyFeasibility` = seule la faisabilité bloque (le CEO peut alors forcer, US4A).
export type OrderChecks = OrderValidation & { onlyFeasibility?: boolean }

// Aperçu des contrôles avant validation (ne modifie rien).
export const getOrderChecks = (eventId: string) => api<OrderChecks>('GET', `/events/${eventId}/checks`)

// Action « Valider la commande » : le serveur exécute les contrôles. Si un contrôle bloque, on renvoie la liste des motifs.
// `force` : forçage de la faisabilité par le CEO (justification obligatoire, tracée).
export async function validateOrderRequest(eventId: string, force?: { justification: string }): Promise<{ ok: true; event: EventRecord } | { ok: false; validation: OrderChecks }> {
  try {
    const body = force ? { forceFeasibility: true, justification: force.justification } : {}
    return { ok: true, event: await api<EventRecord>('POST', `/events/${eventId}/validate`, body) }
  } catch (e) {
    if (e instanceof ApiError && e.status === 422 && (e.body as OrderValidation | null)?.blockers) return { ok: false, validation: e.body as OrderChecks }
    throw e
  }
}
