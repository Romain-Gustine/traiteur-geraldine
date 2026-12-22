// US6 et 6.3 : modifier une commande jusqu'à 24 h avant l'événement (délai réglable). Règles pures : qui applique, qui demande
// un accord, et comment le dire. Après la limite, la modification n'est pas refusée : elle part en demande d'accord au CEO.
import { daysBetween } from './dates'
import type { ResourceNeeds } from './feasibility'
import { formatEuro, formatQuantity, formatTime } from './format'
import { DEFAULT_SETTINGS } from './settings'

export const DEFAULT_DEADLINE_HOURS = DEFAULT_SETTINGS.modification_deadline_hours

export type FieldChanges = Partial<{ guestCount: number; startTime: string; endTime: string; location: string; onsiteContact: string }>
export type LineChange =
  | { op: 'update'; lineId: string; quantity?: number; unitPrice?: number }
  | { op: 'add'; productId: string; quantity: number; unitPrice: number }
  | { op: 'remove'; lineId: string }
export type ItemChange = { itemId: string; quantity: number } // matériel : nouvelle quantité
export type Changeset = { fields?: FieldChanges; lines?: LineChange[]; needs?: Partial<ResourceNeeds>; items?: ItemChange[] }

// Ce qu'on peut modifier, tel que proposé à l'écran.
export const CHANGE_KINDS = ['personnes', 'horaires', 'menu', 'ressources', 'lieu'] as const
export type ChangeKind = (typeof CHANGE_KINDS)[number]
export const CHANGE_KIND_LABELS: Record<ChangeKind, string> = { personnes: 'Nombre de personnes', horaires: 'Horaires', menu: 'Quantités et menu', ressources: 'Équipe et matériel', lieu: 'Lieu et contact' }

// Heures entières avant le début. `now` : date et heure locales « AAAA-MM-JJTHH:MM » (Europe/Brussels).
export function hoursBeforeEvent(eventDate: string, startTime: string | null, now: string): number {
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
  return Math.floor((daysBetween(now.slice(0, 10), eventDate) * 1440 + minutes(startTime ?? '00:00') - minutes(now.slice(11, 16))) / 60)
}

export type ModificationMode = 'direct' | 'demande' | 'refuse'

// 6.3 : le CEO applique toujours. Le commercial applique jusqu'à la limite ; après, sa modification demande l'accord du CEO.
// Un prix sous le minimum demande toujours cet accord. Les autres rôles ne modifient pas une commande.
export function modificationMode(role: string, hoursBefore: number, deadlineHours = DEFAULT_DEADLINE_HOURS, priceIssue = false): ModificationMode {
  if (role === 'admin_ceo') return 'direct'
  if (role !== 'commercial') return 'refuse'
  return priceIssue || hoursBefore < deadlineHours ? 'demande' : 'direct'
}

export function explainMode(mode: ModificationMode, hours: number, deadlineHours: number): string {
  if (mode === 'refuse') return 'Votre rôle ne permet pas de modifier une commande.'
  const left = hours < 0 ? 'L’événement a déjà commencé' : hours < 48 ? `L’événement commence dans ${hours} h` : `L’événement a lieu dans ${Math.floor(hours / 24)} jours`
  if (mode === 'demande') return `${left}, après la limite de ${deadlineHours} h : votre modification partira en demande d’accord au CEO.`
  return `${left} : la modification s’applique tout de suite.`
}

// ---------- Description des changements ----------
export type Team = 'cuisine' | 'logistique' | 'rh' | 'terrain' | 'service' // service = maître d'hôtel ; un chauffeur ne reçoit pas les couverts (6.6)
export type DescribedChange = {
  text: string // « Heure de début : 19:00 → 18:00 » (jamais de prix)
  financialText?: string // version avec les prix, réservée au CEO et au commercial
  teams: readonly Team[] // seules les équipes concernées sont prévenues
}

export type EventSnapshot = { guestCount: number | null; startTime: string | null; endTime: string | null; location: string | null; onsiteContact?: string | null }

// US6-3 : ancienne et nouvelle valeur de chaque champ réellement modifié.
export function describeFieldChanges(before: EventSnapshot, changes: FieldChanges): DescribedChange[] {
  const out: DescribedChange[] = []
  if (changes.guestCount !== undefined && changes.guestCount !== before.guestCount) out.push({ text: `Nombre de personnes : ${before.guestCount ?? '—'} → ${changes.guestCount}`, teams: ['cuisine', 'service'] })
  if (changes.startTime !== undefined && changes.startTime !== (before.startTime ?? '').slice(0, 5)) out.push({ text: `Heure de début : ${formatTime(before.startTime)} → ${changes.startTime}`, teams: ['cuisine', 'logistique', 'rh', 'terrain'] })
  if (changes.endTime !== undefined && changes.endTime !== (before.endTime ?? '').slice(0, 5)) out.push({ text: `Heure de fin : ${formatTime(before.endTime)} → ${changes.endTime}`, teams: ['logistique', 'rh', 'terrain'] })
  if (changes.location !== undefined && changes.location !== before.location) out.push({ text: `Lieu : ${before.location ?? '—'} → ${changes.location}`, teams: ['logistique', 'terrain'] })
  if (changes.onsiteContact !== undefined && changes.onsiteContact !== (before.onsiteContact ?? '')) out.push({ text: `Contact sur place : ${before.onsiteContact || '—'} → ${changes.onsiteContact || '—'}`, teams: ['terrain'] })
  return out
}

export type LineBefore = { label: string; quantity: number; unitPrice: number }

// US6-3 : description d'un changement de ligne du menu. Les prix n'apparaissent que dans `financialText`.
export function describeLineChange(before: LineBefore | null, after: LineBefore | null): DescribedChange | null {
  const teams: readonly Team[] = ['cuisine', 'service']
  if (!before && after) return { text: `Ajout : ${after.label} × ${formatQuantity(after.quantity)}`, financialText: `Ajout : ${after.label} × ${formatQuantity(after.quantity)} à ${formatEuro(after.unitPrice)}`, teams }
  if (before && !after) return { text: `Retrait : ${before.label}`, teams }
  if (before && after) {
    const qty = before.quantity !== after.quantity
    const price = before.unitPrice !== after.unitPrice
    if (!qty && !price) return null
    const parts = [qty && `quantité ${formatQuantity(before.quantity)} → ${formatQuantity(after.quantity)}`, price && `prix ${formatEuro(before.unitPrice)} → ${formatEuro(after.unitPrice)}`].filter(Boolean) as string[]
    return { text: qty ? `${before.label} : quantité ${formatQuantity(before.quantity)} → ${formatQuantity(after.quantity)}` : '', financialText: `${before.label} : ${parts.join(', ')}`, teams: qty ? teams : [] }
  }
  return null
}

export const describeItemChange = (name: string, before: number, after: number): DescribedChange | null =>
  before === after ? null : { text: `${name} : ${formatQuantity(before)} → ${formatQuantity(after)}`, teams: ['logistique'] }

const NEED_WORDS = { serveur: 'serveurs', chauffeur: 'chauffeurs', vehicule: 'véhicules' } as const

// Les RH sont prévenues si le nombre de personnes nécessaires change ; la logistique, si c'est celui des véhicules.
export function describeNeedChanges(before: ResourceNeeds, after: ResourceNeeds): DescribedChange[] {
  return (Object.keys(NEED_WORDS) as (keyof ResourceNeeds)[])
    .filter((k) => before[k] !== after[k])
    .map((k) => ({ text: `Besoin en ${NEED_WORDS[k]} : ${before[k]} → ${after[k]}`, teams: [k === 'vehicule' ? ('logistique' as const) : ('rh' as const)] }))
}

// Ce que lit une équipe : uniquement les changements qui la concernent, sans aucun prix.
export const textsFor = (changes: readonly DescribedChange[], ...teams: Team[]): string[] => changes.filter((c) => c.text !== '' && c.teams.some((t) => teams.includes(t))).map((c) => c.text)
