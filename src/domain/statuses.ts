// Statuts d'un dossier (US12, US4A, US10). Isolés ici pour pouvoir les changer facilement.
// « demande » est une hypothèse de notre part (brouillon) : le backlog liste Devis, Commandé, En cours, Clôturé.

export const EVENT_STATUSES = ['demande', 'devis', 'commande', 'en_cours', 'cloture', 'refuse'] as const
export type EventStatus = (typeof EVENT_STATUSES)[number]

export const STATUS_LABELS: Record<EventStatus, string> = {
  demande: 'Demande',
  devis: 'Devis',
  commande: 'Commandé',
  en_cours: 'En cours',
  cloture: 'Clôturé',
  refuse: 'Refusé', // 6.6 : le client a refusé le devis, le dossier est clos
}

// US12 : en Phase 1, seuls Demande et Devis sont manipulables.
export const MANIPULABLE_STATUSES: readonly EventStatus[] = ['demande', 'devis']

// US12-3 : Demande → Devis. US4B : Devis → Commandé, uniquement par l'action « Valider la commande » (orderValidation.ts).
// US1 / US2 : Commandé → En cours (« Démarrer l'événement »), En cours → Clôturé (« Clôturer »).
const ALLOWED_TRANSITIONS: Record<EventStatus, readonly EventStatus[]> = {
  demande: ['devis'],
  devis: ['commande', 'refuse'],
  commande: ['en_cours'],
  en_cours: ['cloture'],
  cloture: [],
  refuse: [],
}

// US12-3
export function canTransition(from: EventStatus, to: EventStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to)
}

// US12 : un dossier n'est modifiable en Phase 1 que dans un statut manipulable.
export function isEditableInPhase1(status: EventStatus): boolean {
  return MANIPULABLE_STATUSES.includes(status)
}

// ---------- Démarrer et clôturer un événement (règles transverses) ----------
export type LifecycleCheck = { ok: true } | { ok: false; reason: string }

// « Démarrer l'événement » (Commandé → En cours) : maître d'hôtel affecté ou admin_ceo, le jour J.
export function checkStart(p: { role: string; assignedAsMaitreHotel: boolean; status: EventStatus; eventDate: string | null; today: string }): LifecycleCheck {
  if (p.status !== 'commande') return { ok: false, reason: 'Seul un événement au statut Commandé peut être démarré.' }
  if (p.role !== 'admin_ceo' && !(p.role === 'maitre_hotel' && p.assignedAsMaitreHotel)) {
    return { ok: false, reason: 'Seuls le maître d’hôtel affecté à cet événement et l’administrateur peuvent le démarrer.' }
  }
  if (p.eventDate !== p.today) return { ok: false, reason: 'L’événement ne peut être démarré que le jour J.' }
  return { ok: true }
}

// « Clôturer » (En cours → Clôturé) : maître d'hôtel affecté, commercial ou admin_ceo.
export function checkClose(p: { role: string; assignedAsMaitreHotel: boolean; status: EventStatus }): LifecycleCheck {
  if (p.status !== 'en_cours') return { ok: false, reason: 'Seul un événement En cours peut être clôturé.' }
  const allowed = p.role === 'admin_ceo' || p.role === 'commercial' || (p.role === 'maitre_hotel' && p.assignedAsMaitreHotel)
  return allowed ? { ok: true } : { ok: false, reason: 'Seuls le maître d’hôtel affecté, le commercial et l’administrateur peuvent clôturer cet événement.' }
}

// Listes : seul un dossier terminé se range dans les archives (il reste consultable et peut en ressortir).
export const isArchivable = (status: EventStatus): boolean => status === 'cloture' || status === 'refuse'
