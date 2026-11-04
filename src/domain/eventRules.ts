import type { ServiceType } from './serviceTypes'
import { canTransition, type EventStatus } from './statuses'

// Champs d'un dossier saisis par le commercial (US12-1).
export type EventDraft = {
  clientId: string | null
  eventDate: string | null // AAAA-MM-JJ
  location: string | null
  guestCount: number | null
  serviceType: ServiceType | null
}

export type RequiredField = keyof EventDraft

export const REQUIRED_FIELD_LABELS: Record<RequiredField, string> = {
  clientId: 'Client',
  eventDate: 'Date souhaitée',
  location: 'Lieu',
  guestCount: 'Nombre de personnes',
  serviceType: 'Type de prestation',
}

// US12-2 : un champ texte vide (ou que des espaces) est considéré comme manquant.
const isFilled = (v: unknown): boolean =>
  v !== null && v !== undefined && !(typeof v === 'string' && v.trim() === '') && !(typeof v === 'number' && !(v > 0))

// US12-2 : liste des champs obligatoires manquants (bloque seulement le passage au devis).
export function getMissingFields(draft: EventDraft): RequiredField[] {
  return (Object.keys(REQUIRED_FIELD_LABELS) as RequiredField[]).filter((f) => !isFilled(draft[f]))
}

export type TransitionCheck = { ok: true } | { ok: false; reason: string }

// US12-3 : « Préparer le devis » = Demande → Devis, seulement si les champs obligatoires sont complets.
export function checkPrepareQuote(status: EventStatus, draft: EventDraft): TransitionCheck {
  if (!canTransition(status, 'devis')) {
    return { ok: false, reason: 'Ce dossier n’est plus au stade de la demande.' }
  }
  const missing = getMissingFields(draft)
  if (missing.length > 0) {
    const names = missing.map((f) => REQUIRED_FIELD_LABELS[f]).join(', ')
    return { ok: false, reason: `Complétez d’abord : ${names}.` }
  }
  return { ok: true }
}

// US12-1 : validation simple d'un e-mail de contact (facultatif).
export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
}
