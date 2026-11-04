// US3 : absences et disponibilités. Règles pures : saisie, types autorisés, annulation. Seules les absences VALIDÉES bloquent
// la faisabilité (US4A) et les affectations (US7) ; une demande simplement « demandée » ne bloque rien.

import { daysBetween } from './dates'

export const ABSENCE_TYPES = ['conge', 'indisponibilite', 'autre', 'disponibilite'] as const
export type AbsenceType = (typeof ABSENCE_TYPES)[number]
export const ABSENCE_TYPE_LABELS: Record<AbsenceType, string> = {
  conge: 'Congé',
  indisponibilite: 'Indisponibilité',
  autre: 'Autre',
  disponibilite: 'Disponibilité (je peux travailler)',
}

export const ABSENCE_STATUSES = ['demandee', 'validee', 'refusee', 'annulee'] as const
export type AbsenceStatus = (typeof ABSENCE_STATUSES)[number]
export const ABSENCE_STATUS_LABELS: Record<AbsenceStatus, string> = { demandee: 'En attente de validation', validee: 'Validée', refusee: 'Refusée', annulee: 'Annulée' }

// US3-4 : un flexi-job déclare ses disponibilités (même mécanisme) ; les autres employés ne déclarent que des absences.
export function allowedTypes(isFlexiJob: boolean): AbsenceType[] {
  return isFlexiJob ? ['disponibilite', 'indisponibilite', 'autre'] : ['conge', 'indisponibilite', 'autre']
}

export const MAX_DAYS = 366

export type AbsenceInput = { startDate: string; endDate: string; type: string; comment?: string | null }
export type InputCheck = { ok: true } | { ok: false; reason: string }

// US3-1 : début et fin obligatoires, fin au plus tôt le jour du début, type autorisé pour cet employé.
export function checkAbsenceInput(i: AbsenceInput, isFlexiJob: boolean): InputCheck {
  const date = /^\d{4}-\d{2}-\d{2}$/
  if (!date.test(i.startDate) || !date.test(i.endDate) || Number.isNaN(Date.parse(i.startDate)) || Number.isNaN(Date.parse(i.endDate))) return { ok: false, reason: 'Indiquez une date de début et une date de fin.' }
  if (i.endDate < i.startDate) return { ok: false, reason: 'La date de fin ne peut pas être avant la date de début.' }
  if (daysBetween(i.startDate, i.endDate) + 1 > MAX_DAYS) return { ok: false, reason: 'La période est trop longue (366 jours au maximum).' }
  if (!(allowedTypes(isFlexiJob) as string[]).includes(i.type)) return { ok: false, reason: isFlexiJob ? 'Choisissez Disponibilité, Indisponibilité ou Autre.' : 'Choisissez Congé, Indisponibilité ou Autre.' }
  if ((i.comment ?? '').length > 500) return { ok: false, reason: 'Le commentaire est trop long (500 caractères au maximum).' }
  return { ok: true }
}

// US3-1 : on annule sa demande tant qu'elle n'est pas validée.
export const canCancel = (status: AbsenceStatus): boolean => status === 'demandee'

// US3-2 : seule une demande en attente se valide ou se refuse.
export const canDecide = (status: AbsenceStatus): boolean => status === 'demandee'

// Deux périodes se chevauchent (dates incluses).
export const periodsOverlap = (a: { startDate: string; endDate: string }, b: { startDate: string; endDate: string }): boolean => a.startDate <= b.endDate && b.startDate <= a.endDate
