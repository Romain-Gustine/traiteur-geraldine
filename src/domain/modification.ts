// US6 et 6.4 (4 décembre) : modifier une commande. Règles pures : quel effet a chaque nature de changement, qui applique ou
// demande un accord, et comment le dire. Principe : JAMAIS de refus automatique — au pire, la modification part en demande d'accord.

import { daysBetween } from './dates'
import { formatEuro, formatQuantity, formatTime } from './format'
import { DEFAULT_SETTINGS, canDecideChanges, type Settings } from './settings'

export const DEFAULT_DEADLINE_DAYS = DEFAULT_SETTINGS.modification_deadline_days

export type FieldChanges = Partial<{ guestCount: number; startTime: string; endTime: string; location: string; onsiteContact: string }>
export type LineChange =
  | { op: 'update'; lineId: string; quantity?: number; unitPrice?: number }
  | { op: 'add'; productId: string; quantity: number; unitPrice: number }
  | { op: 'remove'; lineId: string }
export type ItemChange = { itemId: string; add: number } // matériel en plus (négatif = en moins)
export type NoteChange = { text: string; readerId: string } // champ libre, à marquer « lu » par la personne désignée
export type Changeset = { fields?: FieldChanges; lines?: LineChange[]; items?: ItemChange[]; note?: NoteChange }

// Types de modification proposés à l'écran (6.4).
export const CHANGE_KINDS = ['personnes', 'horaires', 'menu', 'lieu', 'contact', 'materiel', 'autre'] as const
export type ChangeKind = (typeof CHANGE_KINDS)[number]
export const CHANGE_KIND_LABELS: Record<ChangeKind, string> = {
  personnes: 'Nombre de personnes', horaires: 'Horaires', menu: 'Menu', lieu: 'Lieu', contact: 'Contact sur place', materiel: 'Matériel en plus', autre: 'Autre demande',
}

export const daysBeforeEvent = (eventDate: string, today: string): number => daysBetween(today, eventDate)

export type ModificationMode = 'direct' | 'demande' | 'refuse'

// Ampleur d'une modification, pour la comparer aux seuils du CEO.
export type ChangeSize = {
  guestDelta: number
  materialDelta: number // plus grand écart sur un même article
  heavy: boolean // horaire, lieu ou menu : jamais une « petite » modification
  priceIssue: boolean // un prix passe sous le minimum : accord du CEO nécessaire
}
export const NO_CHANGE: ChangeSize = { guestDelta: 0, materialDelta: 0, heavy: false, priceIssue: false }

// 6.4 : petite modification = sous les seuils, sans toucher à l'horaire, au lieu ni au menu (changer un téléphone, par exemple).
export const isSmallChange = (c: ChangeSize, s: Settings = DEFAULT_SETTINGS): boolean =>
  !c.heavy && !c.priceIssue && Math.abs(c.guestDelta) <= s.small_guests_max && Math.abs(c.materialDelta) <= s.small_material_max

// 6.4 : au-dessus d'un seuil de quantité, le CEO est alerté même si la modification s'applique.
export const needsCeoAlert = (c: ChangeSize, s: Settings = DEFAULT_SETTINGS): boolean => Math.abs(c.materialDelta) > s.small_material_max

// 6.4 : le CEO (ou son délégué) applique toujours. Le commercial applique jusqu'à la date limite, et toujours les petites
// modifications ; sinon sa modification devient une demande d'accord. Les autres rôles ne modifient pas une commande.
export function modificationMode(role: string, daysBefore: number, settings: Settings | number = DEFAULT_SETTINGS, change?: ChangeSize): ModificationMode {
  const s = typeof settings === 'number' ? { ...DEFAULT_SETTINGS, modification_deadline_days: settings } : settings
  if (role === 'admin_ceo') return 'direct'
  if (role !== 'commercial') return 'refuse'
  if (change?.priceIssue) return 'demande' // un prix sous le minimum reste une décision du CEO
  if (canDecideChanges(role, s)) return 'direct'
  if (daysBefore >= s.modification_deadline_days) return 'direct'
  return change && isSmallChange(change, s) ? 'direct' : 'demande'
}

export function explainMode(mode: ModificationMode, role: string, days: number, s: Settings): string {
  const left = days < 0 ? 'L’événement est passé' : days === 0 ? 'L’événement a lieu aujourd’hui' : `L’événement a lieu dans ${days} jour${days > 1 ? 's' : ''}`
  if (mode === 'refuse') return 'Votre rôle ne permet pas de modifier une commande.'
  if (mode === 'demande')
    return `${left}, après la limite de ${s.modification_deadline_days} jours. Les petites modifications s’appliquent tout de suite (jusqu’à ${s.small_guests_max} personnes, ${s.small_material_max} pièces de matériel, un contact). Les autres partent en demande d’accord.`
  if (role === 'admin_ceo' && days < s.modification_deadline_days) return `${left} : vos modifications s’appliquent tout de suite.`
  return `${left} : la modification s’applique tout de suite.`
}

// ---------- Effet selon la nature du changement ----------
export type Team = 'cuisine' | 'logistique' | 'rh' | 'terrain'

// Un changement décrit pour l'historique et les notifications.
export type DescribedChange = {
  text: string // « Heure de début : 19:00 → 18:00 » (jamais de prix)
  financialText?: string // version avec les prix, réservée au CEO et au commercial
  teams: readonly Team[] // seules les équipes concernées sont prévenues, seuls leurs éléments sont à revalider
}

export type EventSnapshot = { guestCount: number | null; startTime: string | null; endTime: string | null; location: string | null; onsiteContact?: string | null }

// US6-3 : ancienne et nouvelle valeur de chaque champ réellement modifié. `rh` n'est jamais ajouté ici pour le nombre de
// personnes : les RH ne sont prévenues que si le nombre de personnes NÉCESSAIRES change (describeNeedChanges).
export function describeFieldChanges(before: EventSnapshot, changes: FieldChanges): DescribedChange[] {
  const out: DescribedChange[] = []
  if (changes.guestCount !== undefined && changes.guestCount !== before.guestCount) out.push({ text: `Nombre de personnes : ${before.guestCount ?? '—'} → ${changes.guestCount}`, teams: ['cuisine'] })
  if (changes.startTime !== undefined && changes.startTime !== (before.startTime ?? '').slice(0, 5)) out.push({ text: `Heure de début : ${formatTime(before.startTime)} → ${changes.startTime}`, teams: ['cuisine', 'logistique', 'rh', 'terrain'] })
  if (changes.endTime !== undefined && changes.endTime !== (before.endTime ?? '').slice(0, 5)) out.push({ text: `Heure de fin : ${formatTime(before.endTime)} → ${changes.endTime}`, teams: ['logistique', 'rh', 'terrain'] })
  if (changes.location !== undefined && changes.location !== before.location) out.push({ text: `Lieu : ${before.location ?? '—'} → ${changes.location}`, teams: ['logistique', 'terrain'] })
  if (changes.onsiteContact !== undefined && changes.onsiteContact !== (before.onsiteContact ?? '')) out.push({ text: `Contact sur place : ${before.onsiteContact || '—'} → ${changes.onsiteContact || '—'}`, teams: ['terrain'] })
  return out
}

export type LineBefore = { label: string; quantity: number; unitPrice: number }

// US6-3 : description d'un changement de ligne du menu. Les prix n'apparaissent que dans `financialText`.
export function describeLineChange(before: LineBefore | null, after: LineBefore | null): DescribedChange | null {
  const teams: readonly Team[] = ['cuisine']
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

// 6.4 : message explicite pour celui qui charge. « 10 chaises en plus : charger 60 et non 50 ».
export function describeItemChange(name: string, before: number, after: number): DescribedChange | null {
  if (before === after) return null
  const n = Math.abs(after - before)
  return { text: `${formatQuantity(n)} ${name.toLowerCase()} en ${after > before ? 'plus' : 'moins'} : charger ${formatQuantity(after)} et non ${formatQuantity(before)}`, teams: ['logistique', 'terrain'] }
}

const NEED_WORDS = { serveur: 'serveurs', cuisinier: 'cuisiniers', chauffeur: 'chauffeurs', vehicule: 'véhicules' } as const
export type NeedCounts = Record<keyof typeof NEED_WORDS, number>

// 6.4 : les RH ne sont prévenues que si le nombre de personnes nécessaires change ; la logistique, si c'est celui des véhicules.
export function describeNeedChanges(before: NeedCounts, after: NeedCounts): DescribedChange[] {
  return (Object.keys(NEED_WORDS) as (keyof NeedCounts)[])
    .filter((k) => before[k] !== after[k])
    .map((k) => ({ text: `Besoin en ${NEED_WORDS[k]} : ${before[k]} → ${after[k]}`, teams: [k === 'vehicule' ? ('logistique' as const) : ('rh' as const)] }))
}

// Ce que lit une équipe : uniquement les changements qui la concernent, sans aucun prix.
export const textsFor = (changes: readonly DescribedChange[], ...teams: Team[]): string[] => changes.filter((c) => c.text !== '' && c.teams.some((t) => teams.includes(t))).map((c) => c.text)

export function sizeOf(before: Pick<EventSnapshot, 'guestCount'>, cs: Changeset, priceIssue = false): ChangeSize {
  const f = cs.fields ?? {}
  return {
    guestDelta: f.guestCount === undefined ? 0 : f.guestCount - (before.guestCount ?? 0),
    materialDelta: (cs.items ?? []).reduce((m, i) => (Math.abs(i.add) > Math.abs(m) ? i.add : m), 0),
    heavy: f.startTime !== undefined || f.endTime !== undefined || f.location !== undefined || (cs.lines ?? []).length > 0,
    priceIssue,
  }
}
