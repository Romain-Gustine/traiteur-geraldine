// US7 : affectations du personnel et des véhicules. Règles pures : éligibilité, conflits (sans les cacher), couverture du besoin.

import { absenceCoversInterval, intervalsOverlap, type Interval } from './dates'
import { formatDayMonth } from './format'
import type { ResourceNeeds } from './feasibility'
import type { FieldSubtype, Role } from './roles'

export const ASSIGN_ROLES = ['serveur', 'chauffeur', 'maitre_hotel'] as const // 6.1 : jamais « cuisinier », tout est produit à la cuisine centrale
export type AssignRole = (typeof ASSIGN_ROLES)[number]
export const ASSIGN_ROLE_LABELS: Record<AssignRole, string> = { serveur: 'Serveur', chauffeur: 'Chauffeur', maitre_hotel: 'Maître d’hôtel' }

// US7-4 et 6.2 : qui peut être affecté à quel poste. Un flexi-job peut être serveur ou chauffeur, et maître d'hôtel s'il y est
// habitué (`canLead`). Un cuisinier n'a AUCUN poste sur un événement (6.1).
export function eligibleRoles(user: { role: Role; fieldSubtype: FieldSubtype | null; canLead?: boolean }): AssignRole[] {
  if (user.role === 'maitre_hotel') return ['maitre_hotel']
  if (user.role !== 'employe_terrain') return []
  if (user.fieldSubtype === 'flexi_job') return user.canLead ? ['serveur', 'chauffeur', 'maitre_hotel'] : ['serveur', 'chauffeur']
  return user.fieldSubtype === 'serveur' || user.fieldSubtype === 'chauffeur' ? [user.fieldSubtype] : []
}

export type ConflictKind = 'deja_affecte' | 'absence' | 'non_disponible'
export type Conflict = { kind: ConflictKind; message: string }

// 6.2 : une personne en congé validé n'est JAMAIS affectée, même par le CEO. Les autres conflits restent forçables par le CEO.
export const isFirmConflict = (c: Conflict): boolean => c.kind === 'absence'

export type OtherBooking = { reference: string; slot: Interval; label: string }
export type AbsenceRange = { startDate: string; endDate: string; type: string }

const ABSENCE_LABELS: Record<string, string> = { conge: 'congé', indisponibilite: 'indisponibilité', autre: 'absence' }
const range = (a: { startDate: string; endDate: string }) => (a.startDate === a.endDate ? `le ${formatDayMonth(a.startDate)}` : `du ${formatDayMonth(a.startDate)} au ${formatDayMonth(a.endDate)}`)

// US7-3 : conflits d'une personne ou d'un véhicule sur le créneau de l'événement.
// - déjà affecté sur un créneau qui chevauche ;
// - personne absente (absence VALIDÉE uniquement, US3) ;
// - flexi-job sans disponibilité validée ce jour-là (hypothèse, voir docs/hypotheses.md).
export function findConflicts(p: {
  slot: Interval
  others: readonly OtherBooking[]
  absences?: readonly AbsenceRange[]
  availabilities?: readonly AbsenceRange[]
  requiresAvailability?: boolean
}): Conflict[] {
  const out: Conflict[] = []
  for (const o of p.others) {
    if (intervalsOverlap(p.slot, o.slot)) out.push({ kind: 'deja_affecte', message: `Déjà pris : ${o.label}${o.reference ? ` (${o.reference})` : ''} sur un créneau qui chevauche` })
  }
  for (const a of p.absences ?? []) {
    if (absenceCoversInterval(a, p.slot)) out.push({ kind: 'absence', message: `Absent (${ABSENCE_LABELS[a.type] ?? 'absence'} validé ${range(a)})` })
  }
  if (p.requiresAvailability && !(p.availabilities ?? []).some((a) => absenceCoversInterval(a, p.slot))) {
    out.push({ kind: 'non_disponible', message: 'Flexi-job sans disponibilité validée pour cette date' })
  }
  return out
}

export type CoverageLine = { kind: 'serveur' | 'chauffeur' | 'vehicule'; label: string; assigned: number; required: number; complete: boolean }
const COVERAGE_LABELS = { serveur: 'Serveurs', chauffeur: 'Chauffeurs', vehicule: 'Véhicules' } as const

// US7-5 : couverture du besoin (« Serveurs : 3 / 5 »). Alimente US10.
export function coverageOf(needs: ResourceNeeds, assigned: readonly { role: AssignRole | null; vehicle: boolean }[]): CoverageLine[] {
  const count = (kind: CoverageLine['kind']) => assigned.filter((a) => (kind === 'vehicule' ? a.vehicle : a.role === kind)).length
  return (['serveur', 'chauffeur', 'vehicule'] as const).map((kind) => {
    const n = count(kind)
    return { kind, label: COVERAGE_LABELS[kind], assigned: n, required: needs[kind], complete: n >= needs[kind] }
  })
}

export const coverageText = (c: CoverageLine): string => `${c.label} : ${c.assigned} / ${c.required}`
export const isFullyCovered = (lines: readonly CoverageLine[]): boolean => lines.every((l) => l.complete)

// Ce qui manque, en toutes lettres : « 1 serveur, 2 chauffeurs » ('' si tout est couvert).
const ONE = { serveur: 'serveur', chauffeur: 'chauffeur', vehicule: 'véhicule' } as const
export const missingText = (lines: readonly CoverageLine[]): string =>
  lines.filter((l) => !l.complete).map((l) => `${l.required - l.assigned} ${ONE[l.kind]}${l.required - l.assigned > 1 ? 's' : ''}`).join(', ')
