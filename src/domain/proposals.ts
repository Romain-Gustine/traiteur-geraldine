// 6.5 : propositions calculées pour les RH, la logistique et la cuisine. Aucune IA : des règles explicites, dont les
// paramètres sont dans les réglages du CEO. La proposition reste modifiable avant et après validation.
import type { ResourceNeeds } from './feasibility'
import type { Role } from './roles'

export const PROPOSAL_DOMAINS = ['rh', 'logistique', 'cuisine'] as const
export type ProposalDomain = (typeof PROPOSAL_DOMAINS)[number]
export const PROPOSAL_LABELS: Record<ProposalDomain, string> = { rh: 'Personnel', logistique: 'Véhicules et matériel', cuisine: 'Cuisine' }

// a_valider = jamais validée ; a_revalider = une modification a touché ces éléments depuis la validation.
export type ProposalStatus = 'a_valider' | 'validee' | 'a_revalider'
export const PROPOSAL_STATUS_LABELS: Record<ProposalStatus, string> = { a_valider: 'À valider', validee: 'Validée', a_revalider: 'À revalider' }

const VALIDATORS: Record<ProposalDomain, readonly Role[]> = {
  rh: ['admin_ceo', 'rh_logistique', 'responsable_evenementiel'],
  logistique: ['admin_ceo', 'rh_logistique', 'responsable_evenementiel'],
  cuisine: ['admin_ceo', 'responsable_cuisine', 'responsable_evenementiel'],
}
export const canValidateProposal = (role: Role, d: ProposalDomain): boolean => VALIDATORS[d].includes(role)

// Matériel proposé, par type de prestation. Noms = articles du stock (table critical_items).
const MATERIAL_RULES: readonly { item: string; types: readonly string[]; quantity: (guests: number) => number }[] = [
  { item: 'Chaises', types: ['mariage', 'evenement_entreprise', 'buffet_froid'], quantity: (g) => g },
  { item: 'Tables rondes', types: ['mariage'], quantity: (g) => Math.ceil(g / 8) },
  { item: 'Verres à vin', types: ['mariage'], quantity: (g) => g * 2 },
  { item: 'Nappes blanches', types: ['evenement_entreprise', 'buffet_froid'], quantity: (g) => Math.ceil(g / 8) },
  { item: 'Chafing dishes', types: ['buffet_chaud'], quantity: (g) => Math.ceil(g / 10) },
]
export const suggestMaterial = (guests: number, serviceType: string | null): Record<string, number> =>
  Object.fromEntries(MATERIAL_RULES.filter((r) => serviceType && r.types.includes(serviceType)).map((r) => [r.item, r.quantity(guests)]))

// Quand le nombre de personnes change, une quantité qui suivait la règle la suit encore ; une quantité décidée à la main ne bouge pas.
export function followMaterial(current: Record<string, number>, serviceType: string | null, guestsBefore: number, guestsAfter: number): Record<string, number> {
  const was = suggestMaterial(guestsBefore, serviceType)
  const next = suggestMaterial(guestsAfter, serviceType)
  return Object.fromEntries(Object.entries(current).map(([k, q]) => [k, was[k] === q && next[k] ? next[k] : q]))
}

// Heure à laquelle la cuisine doit être prête : début moins le délai réglé par le CEO.
export function suggestReadyTime(startTime: string | null, leadMinutes: number): string | null {
  if (!startTime) return null
  const m = Math.max(0, Number(startTime.slice(0, 2)) * 60 + Number(startTime.slice(3, 5)) - leadMinutes)
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

export const staffPhrase = (n: Pick<ResourceNeeds, 'serveur' | 'cuisinier' | 'chauffeur'>): string =>
  [[n.serveur, 'serveur'], [n.cuisinier, 'cuisinier'], [n.chauffeur, 'chauffeur']].filter(([q]) => Number(q) > 0).map(([q, w]) => `${q} ${w}${Number(q) > 1 ? 's' : ''}`).join(', ') || 'Aucun personnel'
