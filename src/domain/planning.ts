// US5 : plages du planning personnel (« Aujourd'hui » par défaut, « Demain », « Cette semaine », puis « À venir »).
import { addDays, mondayOf } from './dates'

export const PLANNING_RANGES = ['today', 'tomorrow', 'week', 'upcoming'] as const
export type PlanningRange = (typeof PLANNING_RANGES)[number]

export const PLANNING_RANGE_LABELS: Record<PlanningRange, string> = {
  today: 'Aujourd’hui',
  tomorrow: 'Demain',
  week: 'Cette semaine',
  upcoming: 'À venir',
}

export const isPlanningRange = (v: unknown): v is PlanningRange => (PLANNING_RANGES as readonly unknown[]).includes(v)

// US5-1 : bornes (incluses) de la plage. « Cette semaine » = du lundi au dimanche ; « À venir » = les 60 prochains jours.
export function rangeBounds(range: PlanningRange, today: string): { from: string; to: string } {
  switch (range) {
    case 'today': return { from: today, to: today }
    case 'tomorrow': return { from: addDays(today, 1), to: addDays(today, 1) }
    case 'week': return { from: mondayOf(today), to: addDays(mondayOf(today), 6) }
    case 'upcoming': return { from: today, to: addDays(today, 60) }
  }
}
