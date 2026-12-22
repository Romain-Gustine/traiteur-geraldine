// 5 et 6.2 : production du jour en cuisine. Les plats sont regroupés par produit, toutes commandes confondues, sans prix.
import { NON_PREPARED_CATEGORIES } from './purchasing'

// Les boissons ne se cuisinent pas : elles ne figurent pas sur l'écran de la cuisine.
export const isCooked = (category: string): boolean => !NON_PREPARED_CATEGORIES.includes(category) && category !== 'Boissons'

export type DishNeed = { productId: string; name: string; unit: string; category: string; quantity: number; readyTime: string | null; eventId: string }
export type DishSlot = { time: string | null; quantity: number }
export type DishStatus = 'a_faire' | 'a_completer' | 'fait'
export type Dish = { productId: string; name: string; unit: string; total: number; slots: DishSlot[]; status: DishStatus; done: number; remaining: number; doneAt: string | null; doneBy: string | null }
export type DoneMark = { productId: string; quantity: number; at: string; by: string | null }

// Un plat « fait » redevient « à compléter » si la quantité commandée augmente ensuite : il reste la différence à produire.
export function groupDishes(needs: readonly DishNeed[], marks: readonly DoneMark[]): Dish[] {
  const byProduct = new Map<string, DishNeed[]>()
  for (const n of needs) if (isCooked(n.category)) byProduct.set(n.productId, [...(byProduct.get(n.productId) ?? []), n])
  const dishes = [...byProduct.values()].map((list): Dish => {
    const total = list.reduce((s, n) => s + n.quantity, 0)
    const slots = new Map<string, number>()
    for (const n of list) slots.set(n.readyTime ?? '', (slots.get(n.readyTime ?? '') ?? 0) + n.quantity)
    const mark = marks.find((m) => m.productId === list[0].productId)
    const done = Math.min(mark?.quantity ?? 0, total)
    return {
      productId: list[0].productId, name: list[0].name, unit: list[0].unit, total,
      slots: [...slots].sort(([a], [b]) => (a || '99').localeCompare(b || '99')).map(([time, quantity]) => ({ time: time || null, quantity })),
      status: !mark ? 'a_faire' : done >= total ? 'fait' : 'a_completer', done, remaining: total - done, doneAt: mark?.at ?? null, doneBy: mark?.by ?? null,
    }
  })
  return dishes.sort((a, b) => (a.slots[0].time ?? '99').localeCompare(b.slots[0].time ?? '99') || a.name.localeCompare(b.name, 'fr'))
}

export const progressOf = (dishes: readonly Pick<Dish, 'status'>[]): { done: number; total: number } => ({ done: dishes.filter((d) => d.status === 'fait').length, total: dishes.length })
