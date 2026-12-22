import type { Dish } from '../domain/kitchen'
import { api } from './http'

// 6.2 : production du jour (aucun prix).
export type KitchenView = { day: string; now: string; canProduce: boolean; dishes: Dish[]; progress: { done: number; total: number }; alerts: { id: string; title: string; lines: string[]; createdAt: string }[] }
export const getKitchen = () => api<KitchenView>('GET', '/kitchen/today')
export const markDish = (productId: string, done: boolean) => api<KitchenView>('POST', `/kitchen/dishes/${productId}`, { done })
export const seeAlert = (id: string) => api<KitchenView>('POST', `/kitchen/alerts/${id}/seen`, {})
