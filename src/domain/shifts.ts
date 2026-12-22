// 6.2 : heures de travail encodées par les RH, pour tout le monde : personnes affectées à un événement, et personnel permanent
// sans événement (cuisiniers fixes, dépôt). Un flexi-job « cuisinier » est planifié un jour en cuisine, jamais sur un événement.
import type { AssignRole } from './assignments'
import { departureTime } from './material'

export const SHIFT_PLACES = ['cuisine', 'depot', 'bureau'] as const
export type ShiftPlace = (typeof SHIFT_PLACES)[number]
export const SHIFT_PLACE_LABELS: Record<ShiftPlace, string> = { cuisine: 'Cuisine centrale', depot: 'Dépôt et logistique', bureau: 'Bureau' }

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
export function checkHours(start: unknown, end: unknown): { ok: true; start: string; end: string } | { ok: false; reason: string } {
  if (typeof start !== 'string' || typeof end !== 'string' || !TIME.test(start) || !TIME.test(end)) return { ok: false, reason: 'Indiquez une heure de début et une heure de fin (HH:MM).' }
  if (start === end) return { ok: false, reason: 'L’heure de fin doit être différente de l’heure de début.' }
  return { ok: true, start, end }
}

// Heures proposées pour une affectation : un chauffeur livre (du départ de la cuisine au début de l'événement), les autres restent sur place.
export function defaultHours(role: AssignRole, start: string, end: string, leadMinutes: number): { start: string; end: string } {
  if (role !== 'chauffeur') return { start, end }
  const from = departureTime(start, leadMinutes) ?? start
  return from === start ? { start, end } : { start: from, end: start }
}
