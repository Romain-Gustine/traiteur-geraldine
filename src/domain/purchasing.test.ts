import { describe, expect, it } from 'vitest'
import { computePurchasing, diffPlans, formatOrderNumber, recipeIssue, toSnapshot, type Ingredient, type NeedLine, type Recipe } from './purchasing'

const ing = (id: string, over: Partial<Ingredient> = {}): Ingredient => ({ id, name: `Ingrédient ${id}`, unit: 'kg', stock: 0, minStock: 0, supplierId: 's1', ...over })
const ingredients = [ing('patate', { name: 'Pommes de terre', stock: 10, minStock: 5 }), ing('boeuf', { name: 'Bœuf', stock: 2, minStock: 3 }), ing('creme', { name: 'Crème', unit: 'L', stock: 0 })]
const recipes = new Map<string, Recipe>([
  ['carbo', { productId: 'carbo', complete: true, lines: [{ ingredientId: 'boeuf', quantityPerPortion: 0.2 }, { ingredientId: 'patate', quantityPerPortion: 0.15 }] }],
  ['gratin', { productId: 'gratin', complete: true, lines: [{ ingredientId: 'patate', quantityPerPortion: 0.2 }, { ingredientId: 'creme', quantityPerPortion: 0.05 }] }],
  ['prestige', { productId: 'prestige', complete: false, lines: [{ ingredientId: 'boeuf', quantityPerPortion: 0.1 }] }],
])
const need = (eventId: string, productId: string, name: string, portions: number, category = 'Plats chauds'): NeedLine => ({ eventId, productId, productName: name, category, portions })

describe('US9 : préparations et achats', () => {
  const plan = computePurchasing([need('e1', 'carbo', 'Carbonade', 100), need('e2', 'carbo', 'Carbonade', 50), need('e2', 'gratin', 'Gratin', 150)], recipes, ingredients)

  it('cumule les portions par produit sur la période', () => {
    expect(plan.preparations).toEqual([
      { productId: 'carbo', name: 'Carbonade', portions: 150, events: 2 },
      { productId: 'gratin', name: 'Gratin', portions: 150, events: 1 },
    ])
  })
  it('calcule la quantité nécessaire, déduit le stock et donne la quantité à acheter', () => {
    const potatoes = plan.purchases.find((p) => p.ingredientId === 'patate')!
    expect(potatoes).toMatchObject({ needed: 52.5, stock: 10, toBuy: 42.5 }) // 150×0,15 + 150×0,2
    expect(plan.purchases.find((p) => p.ingredientId === 'boeuf')).toMatchObject({ needed: 30, stock: 2, toBuy: 28 })
    expect(plan.purchases.find((p) => p.ingredientId === 'creme')).toMatchObject({ needed: 7.5, toBuy: 7.5, unit: 'L' })
  })
  it('rien à acheter si le stock suffit', () => {
    const p = computePurchasing([need('e1', 'gratin', 'Gratin', 10)], recipes, ingredients)
    expect(p.purchases.find((x) => x.ingredientId === 'patate')).toMatchObject({ needed: 2, toBuy: 0 })
  })
  it('signale les produits sous le stock minimum', () => {
    expect(plan.belowMinimum.map((i) => i.id)).toEqual(['boeuf'])
    expect(plan.purchases.find((p) => p.ingredientId === 'boeuf')!.belowMin).toBe(true)
  })
  it('ignore les prestations qui ne se préparent pas (service, livraison)', () => {
    const p = computePurchasing([need('e1', 'service', 'Forfait service', 8, 'Service'), need('e1', 'livraison', 'Livraison', 1, 'Livraison')], recipes, ingredients)
    expect(p.preparations).toEqual([])
    expect(p.blocked).toEqual([])
  })
})

describe('US9 : recette incomplète = blocage, jamais de calcul partiel silencieux', () => {
  it('une fiche incomplète ou absente bloque le produit avec un message clair, sans rien ajouter aux achats', () => {
    const p = computePurchasing([need('e1', 'prestige', 'Buffet froid prestige', 60), need('e1', 'piece', 'Pièce montée', 60), need('e1', 'gratin', 'Gratin', 60)], recipes, ingredients)
    expect(p.blocked.map((b) => b.name)).toEqual(['Buffet froid prestige', 'Pièce montée'])
    expect(p.blocked[0].reason).toContain('incomplète')
    expect(p.blocked[1].reason).toContain('Il n’existe pas de fiche recette')
    expect(p.preparations.map((x) => x.name)).toEqual(['Gratin'])
    expect(p.purchases.find((x) => x.ingredientId === 'boeuf')).toBeUndefined() // la recette partielle du prestige n'est PAS utilisée
  })
  it('une fiche marquée complète mais vide est aussi bloquée', () => {
    expect(recipeIssue('X', { productId: 'x', complete: true, lines: [] })).toContain('aucun ingrédient')
    expect(recipeIssue('X', { productId: 'x', complete: true, lines: [{ ingredientId: 'a', quantityPerPortion: 1 }] })).toBeNull()
  })
})

describe('US9 : écarts avec la dernière liste générée', () => {
  const before = toSnapshot(computePurchasing([need('e1', 'carbo', 'Carbonade', 100)], recipes, ingredients))
  it('affiche « +12 portions de … » après une modification', () => {
    const after = toSnapshot(computePurchasing([need('e1', 'carbo', 'Carbonade', 112)], recipes, ingredients))
    const d = diffPlans(before, after)
    expect(d).toContain('+12 portions de Carbonade')
    expect(d).toContain('+2,4 kg de Bœuf à acheter')
  })
  it('signale un produit ajouté ou retiré, et une baisse', () => {
    const added = diffPlans(before, toSnapshot(computePurchasing([need('e1', 'carbo', 'Carbonade', 100), need('e2', 'gratin', 'Gratin', 40)], recipes, ingredients)))
    expect(added).toContain('Nouveau : 40 portions de Gratin')
    const removed = diffPlans(before, toSnapshot(computePurchasing([], recipes, ingredients)))
    expect(removed).toContain('Plus de préparation : Carbonade (−100 portions)')
    expect(diffPlans(before, toSnapshot(computePurchasing([need('e1', 'carbo', 'Carbonade', 90)], recipes, ingredients)))).toContain('−10 portions de Carbonade')
  })
  it('aucun écart si rien n’a changé', () => {
    expect(diffPlans(before, before)).toEqual([])
  })
})

describe('US9 : numéro de bon de commande', () => {
  it('BC-AAAA-NNNN', () => expect(formatOrderNumber(2026, 3)).toBe('BC-2026-0003'))
})
