// 6.7 : contrôles avant départ. Une case cochée vaut pour une quantité précise : si la commande change, elle est à revérifier.
import { isCooked } from './kitchen'

export const CHECKLISTS = ['logistique', 'cuisine'] as const
export type ChecklistId = (typeof CHECKLISTS)[number]
export const CHECKLIST_LABELS: Record<ChecklistId, string> = { logistique: 'Matériel chargé', cuisine: 'Commande de la cuisine' }

export type CheckItem = { key: string; label: string; quantity: number; unit: string; checked: boolean; checkedBy: string | null }
export type Checklist = { id: ChecklistId; items: CheckItem[]; done: number; total: number; complete: boolean; canCheck: boolean }

export type CheckSource = { key: string; label: string; quantity: number; unit: string; category?: string }
export type CheckMark = { key: string; quantity: number; by: string | null }

export function buildChecklist(id: ChecklistId, sources: readonly CheckSource[], marks: readonly CheckMark[], canCheck: boolean): Checklist {
  const items = sources
    .filter((s) => id === 'logistique' || !s.category || isCooked(s.category) || s.category === 'Boissons')
    .map(({ key, label, quantity, unit }) => {
      const m = marks.find((x) => x.key === key && x.quantity === quantity)
      return { key, label, quantity, unit, checked: Boolean(m), checkedBy: m?.by ?? null }
    })
  const done = items.filter((i) => i.checked).length
  return { id, items, done, total: items.length, complete: done === items.length, canCheck }
}

// Une liste incomplète AVERTIT, sans bloquer.
export const departureWarning = (lists: readonly Pick<Checklist, 'id' | 'done' | 'total' | 'complete'>[]): string | null => {
  const open = lists.filter((l) => !l.complete)
  return open.length === 0 ? null : `Contrôles avant départ incomplets : ${open.map((l) => `${CHECKLIST_LABELS[l.id].toLowerCase()} ${l.done} sur ${l.total}`).join(', ')}.`
}
