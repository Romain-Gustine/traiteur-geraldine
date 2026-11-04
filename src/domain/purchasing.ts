// US9 : calcul des préparations et des achats à partir des dossiers Commandé / En cours et des fiches recettes.
// Règles pures. Principe : une recette incomplète BLOQUE le calcul du produit concerné avec un message clair, jamais de calcul
// partiel silencieux. Aucune donnée financière dans ce module (pas de prix d'ingrédient).

import { formatQuantity } from './format'

// Catégories de produits qui ne se préparent pas en cuisine : pas de recette attendue.
export const NON_PREPARED_CATEGORIES: readonly string[] = ['Service', 'Livraison']

export type NeedLine = { eventId: string; productId: string; productName: string; category: string; portions: number }
export type Recipe = { productId: string; complete: boolean; lines: { ingredientId: string; quantityPerPortion: number }[] }
export type Ingredient = { id: string; name: string; unit: string; stock: number; minStock: number; supplierId: string | null }

export type Preparation = { productId: string; name: string; portions: number; events: number }
export type Blocked = { productId: string; name: string; portions: number; reason: string }
export type PurchaseLine = { ingredientId: string; name: string; unit: string; supplierId: string | null; needed: number; stock: number; toBuy: number; minStock: number; belowMin: boolean }
export type Plan = { preparations: Preparation[]; blocked: Blocked[]; purchases: PurchaseLine[]; belowMinimum: Ingredient[] }

// US9-4 : une recette est utilisable si elle est marquée complète ET contient au moins un ingrédient.
export function recipeIssue(name: string, r: Recipe | undefined): string | null {
  if (!r) return `Il n’existe pas de fiche recette pour « ${name} ».`
  if (r.lines.length === 0) return `La fiche recette de « ${name} » ne contient aucun ingrédient.`
  if (!r.complete) return `La fiche recette de « ${name} » est incomplète.`
  return null
}

export function computePurchasing(needs: readonly NeedLine[], recipes: ReadonlyMap<string, Recipe>, ingredients: readonly Ingredient[]): Plan {
  // Portions à préparer par produit (tous dossiers de la période cumulés).
  const byProduct = new Map<string, Preparation & { category: string; eventIds: Set<string> }>()
  for (const n of needs) {
    if (NON_PREPARED_CATEGORIES.includes(n.category)) continue
    const p = byProduct.get(n.productId) ?? { productId: n.productId, name: n.productName, portions: 0, events: 0, category: n.category, eventIds: new Set<string>() }
    p.portions += n.portions
    p.eventIds.add(n.eventId)
    byProduct.set(n.productId, p)
  }

  const preparations: Preparation[] = []
  const blocked: Blocked[] = []
  const needed = new Map<string, number>()
  for (const p of [...byProduct.values()].sort((a, b) => a.name.localeCompare(b.name, 'fr'))) {
    const r = recipes.get(p.productId)
    const issue = recipeIssue(p.name, r)
    if (issue) {
      // Aucun calcul partiel : ce produit n'ajoute rien aux achats, et le blocage est signalé.
      blocked.push({ productId: p.productId, name: p.name, portions: p.portions, reason: `${issue} Les ingrédients de ces ${formatQuantity(p.portions)} portions ne sont pas calculés : complétez la fiche recette.` })
      continue
    }
    preparations.push({ productId: p.productId, name: p.name, portions: p.portions, events: p.eventIds.size })
    for (const l of r!.lines) needed.set(l.ingredientId, (needed.get(l.ingredientId) ?? 0) + p.portions * l.quantityPerPortion)
  }

  const round = (n: number) => Math.round(n * 1000) / 1000
  const purchases: PurchaseLine[] = []
  for (const ing of ingredients) {
    const need = round(needed.get(ing.id) ?? 0)
    if (need <= 0) continue
    purchases.push({ ingredientId: ing.id, name: ing.name, unit: ing.unit, supplierId: ing.supplierId, needed: need, stock: ing.stock, toBuy: round(Math.max(0, need - ing.stock)), minStock: ing.minStock, belowMin: ing.stock < ing.minStock })
  }
  purchases.sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  // US9-5 : produits sous le stock minimum, indépendamment de la période.
  const belowMinimum = ingredients.filter((i) => i.stock < i.minStock)
  return { preparations, blocked, purchases, belowMinimum }
}

// ---------- Écarts avec la dernière liste générée (US9-7) ----------
export type Snapshot = { preparations: { productId: string; name: string; portions: number }[]; purchases: { ingredientId: string; name: string; unit: string; toBuy: number }[] }

export const toSnapshot = (p: Plan): Snapshot => ({
  preparations: p.preparations.map((x) => ({ productId: x.productId, name: x.name, portions: x.portions })),
  purchases: p.purchases.map((x) => ({ ingredientId: x.ingredientId, name: x.name, unit: x.unit, toBuy: x.toBuy })),
})

const signed = (n: number) => `${n > 0 ? '+' : '−'}${formatQuantity(Math.abs(Math.round(n * 1000) / 1000))}`

// Ex. « +12 portions de Buffet chaud du terroir », « −2,5 kg de Pommes de terre à acheter ».
export function diffPlans(previous: Snapshot, current: Snapshot): string[] {
  const out: string[] = []
  const prev = new Map(previous.preparations.map((p) => [p.productId, p]))
  for (const c of current.preparations) {
    const p = prev.get(c.productId)
    if (!p) out.push(`Nouveau : ${formatQuantity(c.portions)} portions de ${c.name}`)
    else if (c.portions !== p.portions) out.push(`${signed(c.portions - p.portions)} portion${Math.abs(c.portions - p.portions) > 1 ? 's' : ''} de ${c.name}`)
    prev.delete(c.productId)
  }
  for (const p of prev.values()) out.push(`Plus de préparation : ${p.name} (−${formatQuantity(p.portions)} portions)`)

  const prevBuy = new Map(previous.purchases.map((p) => [p.ingredientId, p]))
  for (const c of current.purchases) {
    const p = prevBuy.get(c.ingredientId)
    const before = p?.toBuy ?? 0
    if (Math.abs(c.toBuy - before) > 0.0005) out.push(`${signed(c.toBuy - before)} ${c.unit} de ${c.name} à acheter`)
    prevBuy.delete(c.ingredientId)
  }
  for (const p of prevBuy.values()) if (p.toBuy > 0) out.push(`${signed(-p.toBuy)} ${p.unit} de ${p.name} à acheter`)
  return out
}

export const PO_STATUSES = ['brouillon', 'envoye'] as const
export type PoStatus = (typeof PO_STATUSES)[number]
export const PO_STATUS_LABELS: Record<PoStatus, string> = { brouillon: 'Brouillon', envoye: 'Envoyé' }
export const formatOrderNumber = (year: number, n: number): string => `BC-${year}-${String(n).padStart(4, '0')}`
