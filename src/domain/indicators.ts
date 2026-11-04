// US10 : règles des indicateurs du tableau de bord, CENTRALISÉES dans ce seul fichier (seuils explicites, faciles à changer).
//
//  Personnel et véhicules :
//    - vert        : le besoin est couvert ;
//    - À compléter : incomplet à plus de J-3 (neutre, pas d'alerte) ;
//    - orange      : incomplet entre J-3 et J-2 ;
//    - rouge       : incomplet à J-1 ou le jour J (et au-delà).
//  Stock : vert si le stock critique couvre tous les événements du jour, rouge sinon.

import type { CoverageLine } from './assignments'
import { formatQuantity } from './format'

export type IndicatorLevel = 'vert' | 'a_completer' | 'orange' | 'rouge' | 'neutre'
export type Indicator = { level: IndicatorLevel; text: string; reason: string | null }

// Seuils (en jours avant l'événement).
export const THRESHOLDS = { aCompleterAbove: 3, orangeFrom: 3, orangeTo: 2 } as const

export const LEVEL_TEXT: Record<IndicatorLevel, string> = { vert: 'complet', a_completer: 'à compléter', orange: 'attention', rouge: 'urgent', neutre: 'sans objet' }

// US10-5 : niveau d'urgence d'un manque selon le nombre de jours restants.
export function incompleteLevel(daysBefore: number): Exclude<IndicatorLevel, 'vert' | 'neutre'> {
  if (daysBefore > THRESHOLDS.aCompleterAbove) return 'a_completer'
  if (daysBefore >= THRESHOLDS.orangeTo) return 'orange' // J-3 et J-2
  return 'rouge' // J-1, jour J, et événement en cours
}

const joinLines = (lines: readonly CoverageLine[]) => lines.map((l) => `${l.label} : ${formatQuantity(l.assigned)} / ${formatQuantity(l.required)}`).join(', ')
const dayLabel = (d: number) => (d <= 0 ? 'le jour J' : `à J-${d}`)

function coverageIndicator(lines: readonly CoverageLine[], daysBefore: number): Indicator {
  const missing = lines.filter((l) => !l.complete)
  if (missing.length === 0) return { level: 'vert', text: LEVEL_TEXT.vert, reason: null }
  const level = incompleteLevel(daysBefore)
  return { level, text: LEVEL_TEXT[level], reason: `Incomplet ${dayLabel(daysBefore)} — ${joinLines(missing)}` }
}

// US10-2 : personnel = serveurs, cuisiniers et chauffeurs affectés par rapport au besoin.
export const staffIndicator = (coverage: readonly CoverageLine[], daysBefore: number): Indicator => coverageIndicator(coverage.filter((l) => l.kind !== 'vehicule'), daysBefore)
// US10-2 : véhicules affectés par rapport au besoin.
export const vehicleIndicator = (coverage: readonly CoverageLine[], daysBefore: number): Indicator => coverageIndicator(coverage.filter((l) => l.kind === 'vehicule'), daysBefore)

// US10-2 : stock critique. `shortages` = messages de manque d'articles pour ce dossier, ce jour-là (tous dossiers du jour cumulés).
export function stockIndicator(shortages: readonly string[]): Indicator {
  return shortages.length === 0 ? { level: 'vert', text: LEVEL_TEXT.vert, reason: null } : { level: 'rouge', text: 'insuffisant', reason: shortages.join(' ; ') }
}

export const NOT_APPLICABLE = (reason: string): Indicator => ({ level: 'neutre', text: LEVEL_TEXT.neutre, reason })

// US10-4 : indicateurs en tête de tableau de bord.
export type KpiEvent = { status: string; guestCount: number | null; staffed: boolean }
export function weekKpis(events: readonly KpiEvent[]): { events: number; guests: number; staffedPct: number | null } {
  const running = events.filter((e) => e.status === 'commande' || e.status === 'en_cours')
  return {
    events: events.length,
    guests: events.reduce((s, e) => s + (e.guestCount ?? 0), 0),
    staffedPct: running.length === 0 ? null : Math.round((running.filter((e) => e.staffed).length / running.length) * 100),
  }
}
