import { api } from './http'

// 5 : chiffre d'affaires par jour (CEO seulement, contrôlé par le serveur).
export type RevenueDay = { date: string; events: number; amount: number }
export type Revenue = { from: string; to: string; today: string; previous: string; next: string; days: RevenueDay[] }
export const getRevenue = (from?: string) => api<Revenue>('GET', `/revenue${from ? `?from=${from}` : ''}`)
