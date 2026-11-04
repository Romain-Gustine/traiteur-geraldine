import { api } from './http'

export type PricedProduct = { id: string; name: string; category: string; unit: string; salePrice: number; minPrice: number }
export type PriceHistoryEntry = { id: number; product: string; field: string; oldValue: string | null; newValue: string | null; changedAt: string; changedBy: string | null }

// US4B-1 : catalogue avec prix de vente et prix minimum (admin_ceo et responsable_cuisine uniquement, contrôlé par le serveur).
export const listPricing = () => api<PricedProduct[]>('GET', '/pricing')
export const updatePricing = (productId: string, salePrice: number, minPrice: number) => api<PricedProduct>('PUT', `/pricing/${productId}`, { salePrice, minPrice })
export const listPriceHistory = () => api<PriceHistoryEntry[]>('GET', '/pricing/history')
