import { api } from './http'

// 6.3 : demandes de dérogation de prix, décidées par le CEO seul.
export type OverrideRequest = {
  id: string; eventId: string; reference: string; title: string; customer: string; product: string; quantity: number
  price: number; minPrice: number; effect: number; kind: string | null; reason: string | null; requestedBy: string | null; requestedAt: string
}
export const listOverrides = () => api<OverrideRequest[]>('GET', '/overrides')
export const acceptOverride = (id: string, reason?: string) => api<{ ok: true }>('POST', `/overrides/${id}/accept`, reason ? { reason } : {})
export const refuseOverride = (id: string, reason: string) => api<{ ok: true }>('POST', `/overrides/${id}/refuse`, { reason })
