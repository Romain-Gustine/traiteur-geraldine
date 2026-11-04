// Statuts d'un dossier (US12, US4A, US10). Isolés ici pour pouvoir les changer facilement.
// « demande » est une hypothèse de notre part (brouillon) : le backlog liste Devis, Commandé, En cours, Clôturé.

export const EVENT_STATUSES = ['demande', 'devis', 'commande', 'en_cours', 'cloture'] as const
export type EventStatus = (typeof EVENT_STATUSES)[number]

export const STATUS_LABELS: Record<EventStatus, string> = {
  demande: 'Demande',
  devis: 'Devis',
  commande: 'Commandé',
  en_cours: 'En cours',
  cloture: 'Clôturé',
}

// US12 : en Phase 1, seuls Demande et Devis sont manipulables.
export const MANIPULABLE_STATUSES: readonly EventStatus[] = ['demande', 'devis']

// US12-3 : Demande → Devis. US4B : Devis → Commandé, uniquement par l'action « Valider la commande » (orderValidation.ts).
const ALLOWED_TRANSITIONS: Record<EventStatus, readonly EventStatus[]> = {
  demande: ['devis'],
  devis: ['commande'],
  commande: [],
  en_cours: [],
  cloture: [],
}

// US12-3
export function canTransition(from: EventStatus, to: EventStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to)
}

// US12 : un dossier n'est modifiable en Phase 1 que dans un statut manipulable.
export function isEditableInPhase1(status: EventStatus): boolean {
  return MANIPULABLE_STATUSES.includes(status)
}
