import type { Dish, KitchenCapacity } from '../domain/kitchen'
import { api } from './http'

// 6.1 : plats à préparer, jour par jour. Ni événement, ni lieu, ni prix. `capacity` : responsables seulement ; `shift` : mes heures.
export type KitchenDay = { day: string; dishes: Dish[]; capacity: KitchenCapacity | null; shift: { start: string; end: string } | null }
export const getKitchen = () => api<{ today: string; now: string; days: KitchenDay[] }>('GET', '/kitchen')
