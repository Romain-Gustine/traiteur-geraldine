// 6.1 : la cuisine centrale. Un cuisinier ne va JAMAIS sur le lieu d'un événement : tout est produit à l'avance, puis livré.
// Il voit quels plats préparer, en quelle quantité, pour quelle date et quelle heure (le départ), sans événement ni prix.
import { formatDayMonth } from './format'
import { NON_PREPARED_CATEGORIES } from './purchasing'

// Les boissons ne se cuisinent pas : elles ne figurent pas sur l'écran de la cuisine.
export const isCooked = (category: string): boolean => !NON_PREPARED_CATEGORIES.includes(category) && category !== 'Boissons'

export type DishNeed = { productId: string; name: string; unit: string; category: string; quantity: number; readyTime: string | null }
export type DishSlot = { time: string | null; quantity: number }
export type Dish = { productId: string; name: string; unit: string; total: number; slots: DishSlot[] }

// Plats d'une journée, regroupés par produit, toutes commandes confondues. Le premier départ d'abord.
export function groupDishes(needs: readonly DishNeed[]): Dish[] {
  const byProduct = new Map<string, DishNeed[]>()
  for (const n of needs) if (isCooked(n.category)) byProduct.set(n.productId, [...(byProduct.get(n.productId) ?? []), n])
  return [...byProduct.values()]
    .map((list): Dish => {
      const slots = new Map<string, number>()
      for (const n of list) slots.set(n.readyTime ?? '', (slots.get(n.readyTime ?? '') ?? 0) + n.quantity)
      return {
        productId: list[0].productId, name: list[0].name, unit: list[0].unit, total: list.reduce((s, n) => s + n.quantity, 0),
        slots: [...slots].sort(([a], [b]) => (a || '99').localeCompare(b || '99')).map(([time, quantity]) => ({ time: time || null, quantity })),
      }
    })
    .sort((a, b) => (a.slots[0].time ?? '99').localeCompare(b.slots[0].time ?? '99') || a.name.localeCompare(b.name, 'fr'))
}

// La capacité se raisonne par JOUR DE PRODUCTION, jamais par événement. Hypothèse : un cuisinier produit pour 60 convives par jour.
export const GUESTS_PER_COOK = 60
export type KitchenCapacity = { day: string; guests: number; cooksNeeded: number; cooksPresent: number; missing: number; ok: boolean; message: string | null }

export function kitchenCapacity(day: string, guests: number, cooksPresent: number): KitchenCapacity {
  const cooksNeeded = Math.ceil(guests / GUESTS_PER_COOK)
  const missing = Math.max(0, cooksNeeded - cooksPresent)
  const s = (n: number) => (n > 1 ? 's' : '')
  return {
    day, guests, cooksNeeded, cooksPresent, missing, ok: missing === 0,
    message: missing === 0 ? null : `Cuisine centrale : il manque ${missing} cuisinier${s(missing)} le ${formatDayMonth(day)} (${cooksPresent} présent${s(cooksPresent)}, ${cooksNeeded} nécessaire${s(cooksNeeded)} pour ${guests} convives)`,
  }
}
