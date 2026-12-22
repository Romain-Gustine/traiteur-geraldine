// US4A : faisabilité d'un dossier à une date. Règles pures (aucun accès base ni réseau), partagées avec le serveur.
// Les besoins en personnel sont PROPOSÉS par une règle explicite (hypothèse à valider avec le client), puis modifiables.

import { formatDayMonth, formatQuantity } from './format'
import type { KitchenCapacity } from './kitchen'

export const RESOURCE_KINDS = ['serveur', 'chauffeur', 'vehicule'] as const // 6.1 : pas de cuisinier par événement
export type ResourceKind = (typeof RESOURCE_KINDS)[number]
export type StaffKind = Exclude<ResourceKind, 'vehicule'>

export const RESOURCE_LABELS: Record<ResourceKind, { one: string; many: string; short: string }> = {
  serveur: { one: 'serveur', many: 'serveurs', short: 'Serveurs' },
  chauffeur: { one: 'chauffeur', many: 'chauffeurs', short: 'Chauffeurs' },
  vehicule: { one: 'véhicule', many: 'véhicules', short: 'Véhicules' },
}

export type ResourceNeeds = Record<ResourceKind, number>

// US4A (hypothèse) : 1 serveur pour 25 personnes, 1 chauffeur et 1 véhicule par tranche de 150.
export const GUESTS_PER: ResourceNeeds = { serveur: 25, chauffeur: 150, vehicule: 150 }

// US4A : proposition de besoins. Une livraison seule n'a pas besoin de serveurs (hypothèse).
export function suggestNeeds(guestCount: number, serviceType: string | null = null): ResourceNeeds {
  const guests = Math.max(1, Math.floor(guestCount))
  const n = (k: ResourceKind) => Math.ceil(guests / GUESTS_PER[k])
  return { serveur: serviceType === 'livraison' ? 0 : n('serveur'), chauffeur: n('chauffeur'), vehicule: n('vehicule') }
}

export const sameNeeds = (a: ResourceNeeds, b: ResourceNeeds): boolean => RESOURCE_KINDS.every((k) => a[k] === b[k])

// Ce que l'entreprise peut mobiliser un jour donné (absences validées déjà déduites).
export type Supply = {
  staff: Record<StaffKind, number> // personnel permanent disponible, par type
  flexi: number // flexi-jobs disponibles : renfort pour n'importe quel type de personnel
  vehicles: number
  kitchen?: KitchenCapacity // capacité de la cuisine centrale ce jour-là, toutes commandes confondues (6.1)
  items: Record<string, { name: string; unit: string; stock: number }>
}

// Ce que réclame un dossier (Commandé ou En cours, ou celui qu'on valide).
export type Demand = { eventId: string; reference: string; needs: ResourceNeeds; items: Record<string, number> }

export type Shortage = { resource: ResourceKind | 'article' | 'cuisine'; name: string; missing: number; available: number; required: number; message: string }
export type ResourceLine = { resource: ResourceKind | 'article' | 'cuisine'; name: string; required: number; available: number }
export type FeasibilityLevel = 'vert' | 'orange' | 'rouge'
export type FeasibilityReport = {
  level: FeasibilityLevel
  label: string
  date: string
  shortages: Shortage[]
  lines: ResourceLine[]
  flexiUsed: number
  messages: string[]
}

export const LEVEL_LABELS: Record<FeasibilityLevel, string> = {
  vert: 'Tout est disponible',
  orange: 'Disponible, sans marge',
  rouge: 'Ressources insuffisantes',
}

const plural = (n: number, k: ResourceKind) => `${formatQuantity(n)} ${n > 1 ? RESOURCE_LABELS[k].many : RESOURCE_LABELS[k].one}`

// US4A : vérifie, pour la date, personnel par type (flexi-jobs en renfort), véhicules et stock critique,
// en cumulant tous les dossiers du jour. Ex. « Il manque 2 serveurs le 14/11 : 3 disponibles, 5 requis ».
// `focusEventId` : le dossier examiné. Un manque existant sur une ressource qu'il n'utilise pas (déjà accepté par un forçage,
// par exemple) ne lui est pas reproché ; sans `focusEventId` (tableau de bord), tous les manques du jour sont rapportés.
export function checkFeasibility(date: string, demands: readonly Demand[], supply: Supply, focusEventId?: string): FeasibilityReport {
  const day = formatDayMonth(date)
  const shared = demands.length > 1 ? ' (en cumulant les autres dossiers du jour)' : ''
  const total = (k: ResourceKind) => demands.reduce((s, d) => s + d.needs[k], 0)
  const shortages: Shortage[] = []
  const lines: ResourceLine[] = []
  let flexiLeft = supply.flexi
  let flexiUsed = 0
  let tight = false

  for (const k of ['serveur', 'chauffeur'] as const) {
    const required = total(k)
    const own = supply.staff[k]
    const deficit = Math.max(0, required - own)
    const useFlexi = Math.min(deficit, flexiLeft)
    flexiLeft -= useFlexi
    flexiUsed += useFlexi
    const available = own + useFlexi
    lines.push({ resource: k, name: RESOURCE_LABELS[k].short, required, available })
    if (required > available) {
      const missing = required - available
      shortages.push({ resource: k, name: RESOURCE_LABELS[k].short, missing, available, required, message: `Il manque ${plural(missing, k)} le ${day} : ${available} disponible${available > 1 ? 's' : ''}, ${required} requis${shared}` })
    } else if (required > 0 && required === available) tight = true
  }

  const vRequired = total('vehicule')
  lines.push({ resource: 'vehicule', name: RESOURCE_LABELS.vehicule.short, required: vRequired, available: supply.vehicles })
  if (vRequired > supply.vehicles) {
    const missing = vRequired - supply.vehicles
    shortages.push({ resource: 'vehicule', name: 'Véhicules', missing, available: supply.vehicles, required: vRequired, message: `Il manque ${plural(missing, 'vehicule')} le ${day} : ${supply.vehicles} disponible${supply.vehicles > 1 ? 's' : ''}, ${vRequired} requis${shared}` })
  } else if (vRequired > 0 && vRequired === supply.vehicles) tight = true

  // 6.1 : la cuisine se raisonne par jour de production, jamais par événement.
  const cook = supply.kitchen
  if (cook && cook.cooksNeeded > 0) {
    lines.push({ resource: 'cuisine', name: 'Cuisine centrale (cuisiniers ce jour-là)', required: cook.cooksNeeded, available: cook.cooksPresent })
    if (cook.message) shortages.push({ resource: 'cuisine', name: 'Cuisine centrale', missing: cook.missing, available: cook.cooksPresent, required: cook.cooksNeeded, message: cook.message })
  }

  const itemTotals = new Map<string, number>()
  for (const d of demands) for (const [id, q] of Object.entries(d.items)) itemTotals.set(id, (itemTotals.get(id) ?? 0) + q)
  for (const [id, required] of itemTotals) {
    const it = supply.items[id]
    if (!it || required <= 0) continue
    lines.push({ resource: 'article', name: it.name, required, available: it.stock })
    if (required > it.stock) {
      shortages.push({ resource: 'article', name: it.name, missing: required - it.stock, available: it.stock, required, message: `Stock insuffisant pour « ${it.name} » le ${day} : ${formatQuantity(it.stock)} en stock, ${formatQuantity(required)} requis${shared}` })
    }
  }

  const focus = focusEventId ? demands.find((d) => d.eventId === focusEventId) : undefined
  if (focus) {
    const uses = (s: Shortage) => (s.resource === 'article' ? Object.entries(focus.items).some(([id, q]) => q > 0 && supply.items[id]?.name === s.name) : s.resource === 'cuisine' || focus.needs[s.resource] > 0)
    for (let i = shortages.length - 1; i >= 0; i--) if (!uses(shortages[i])) shortages.splice(i, 1)
  }

  const level: FeasibilityLevel = shortages.length > 0 ? 'rouge' : flexiUsed > 0 || tight ? 'orange' : 'vert'
  const label = level === 'orange' && flexiUsed > 0 ? `Disponible avec ${flexiUsed} flexi-job${flexiUsed > 1 ? 's' : ''} en renfort` : LEVEL_LABELS[level]
  return { level, label, date, shortages, lines, flexiUsed, messages: shortages.map((s) => s.message) }
}
