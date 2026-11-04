// US6 : modifier une commande à la dernière minute. Règles pures : date limite, qui applique ou demande, description des changements.

import { daysBetween } from './dates'
import { formatEuro, formatQuantity, formatTime } from './format'

// US6 (hypothèse tirée du site public : modifications possibles jusqu'à une semaine avant l'événement).
export const DEFAULT_DEADLINE_DAYS = 7

export type FieldChanges = Partial<{ guestCount: number; startTime: string; endTime: string; location: string }>
export type LineChange =
  | { op: 'update'; lineId: string; quantity?: number; unitPrice?: number }
  | { op: 'add'; productId: string; quantity: number; unitPrice: number }
  | { op: 'remove'; lineId: string }
export type Changeset = { fields?: FieldChanges; lines?: LineChange[] }

// Nombre de jours entre aujourd'hui et l'événement (J-7 → 7).
export const daysBeforeEvent = (eventDate: string, today: string): number => daysBetween(today, eventDate)

export type ModificationMode = 'direct' | 'demande' | 'refuse'

// US6-2 : admin_ceo applique toujours directement (tracé) ; le commercial applique directement jusqu'à la date limite,
// puis sa modification devient une demande en attente d'accord de admin_ceo ; les autres rôles ne modifient pas.
export function modificationMode(role: string, daysBefore: number, deadlineDays: number = DEFAULT_DEADLINE_DAYS): ModificationMode {
  if (role === 'admin_ceo') return 'direct'
  if (role === 'commercial') return daysBefore >= deadlineDays ? 'direct' : 'demande'
  return 'refuse'
}

export const MODE_EXPLANATION: Record<ModificationMode, (days: number, deadline: number) => string> = {
  direct: (days, deadline) => `La modification s’applique tout de suite (limite : ${deadline} jours avant l’événement, il en reste ${days}).`,
  demande: (days, deadline) => `L’événement a lieu dans ${Math.max(days, 0)} jour${days > 1 ? 's' : ''}, au-delà de la date limite de ${deadline} jours : votre modification sera envoyée à l’administrateur, qui l’acceptera ou la refusera.`,
  refuse: () => 'Votre rôle ne permet pas de modifier une commande.',
}

// Un changement décrit pour l'historique et les notifications.
export type DescribedChange = {
  text: string // « Heure de début : 19:00 → 18:00 » (jamais de prix)
  financialText?: string // version avec les prix, réservée à l'administrateur et au commercial
  scope: 'terrain' | 'cuisine' // terrain = horaire ou lieu : prévient aussi tous les employés affectés
}

export type EventSnapshot = { guestCount: number | null; startTime: string | null; endTime: string | null; location: string | null }

// US6-3 : ancienne et nouvelle valeur de chaque champ réellement modifié.
export function describeFieldChanges(before: EventSnapshot, changes: FieldChanges): DescribedChange[] {
  const out: DescribedChange[] = []
  if (changes.guestCount !== undefined && changes.guestCount !== before.guestCount) out.push({ text: `Nombre de personnes : ${before.guestCount ?? '—'} → ${changes.guestCount}`, scope: 'cuisine' })
  if (changes.startTime !== undefined && changes.startTime !== (before.startTime ?? '').slice(0, 5)) out.push({ text: `Heure de début : ${formatTime(before.startTime)} → ${changes.startTime}`, scope: 'terrain' })
  if (changes.endTime !== undefined && changes.endTime !== (before.endTime ?? '').slice(0, 5)) out.push({ text: `Heure de fin : ${formatTime(before.endTime)} → ${changes.endTime}`, scope: 'terrain' })
  if (changes.location !== undefined && changes.location !== before.location) out.push({ text: `Lieu : ${before.location ?? '—'} → ${changes.location}`, scope: 'terrain' })
  return out
}

export type LineBefore = { label: string; quantity: number; unitPrice: number }

// US6-3 : description d'un changement de ligne. Les prix n'apparaissent que dans `financialText`.
export function describeLineChange(before: LineBefore | null, after: { label: string; quantity: number; unitPrice: number } | null): DescribedChange | null {
  if (!before && after) return { text: `Ajout : ${after.label} × ${formatQuantity(after.quantity)}`, financialText: `Ajout : ${after.label} × ${formatQuantity(after.quantity)} à ${formatEuro(after.unitPrice)}`, scope: 'cuisine' }
  if (before && !after) return { text: `Retrait : ${before.label}`, scope: 'cuisine' }
  if (before && after) {
    const qty = before.quantity !== after.quantity
    const price = before.unitPrice !== after.unitPrice
    if (!qty && !price) return null
    const parts = [qty && `quantité ${formatQuantity(before.quantity)} → ${formatQuantity(after.quantity)}`, price && `prix ${formatEuro(before.unitPrice)} → ${formatEuro(after.unitPrice)}`].filter(Boolean) as string[]
    return { text: qty ? `${before.label} : quantité ${formatQuantity(before.quantity)} → ${formatQuantity(after.quantity)}` : '', financialText: `${before.label} : ${parts.join(', ')}`, scope: 'cuisine' }
  }
  return null
}

// US6-3 : qui est prévenu. Cuisine et RH reçoivent tout (hors prix) ; les employés affectés seulement horaire et lieu.
export function splitForRecipients(changes: readonly DescribedChange[]): { forOffice: string[]; forAssigned: string[] } {
  return {
    forOffice: changes.map((c) => c.text).filter((t) => t !== ''),
    forAssigned: changes.filter((c) => c.scope === 'terrain').map((c) => c.text),
  }
}
