// US9 : données fictives des achats (fournisseurs, ingrédients, fiches recettes, bons de commande) — EXCLUSIVEMENT fictives.
// Au moins 2 produits n'ont volontairement pas de recette complète : « Buffet froid prestige » (incomplète) et
// « Pièce montée (choux) » (aucune fiche), pour démontrer le blocage clair du calcul.

import { addDays } from '../src/domain/dates.ts'
import { toSnapshot, type Snapshot } from '../src/domain/purchasing.ts'
import { newId } from './db.ts'
import { defaultPeriod, generateOrders, planFor } from './purchasing.ts'
import type { SeedContext } from './seed.ts'

const SUPPLIERS: [string, string][] = [
  ['Boucherie Dupont & Fils', 'commandes@boucherie-dupont.example.com · 081 00 00 01'],
  ['Poissonnerie du Port', 'commandes@poissonnerie-port.example.com · 081 00 00 02'],
  ['Maraîchers Réunis', 'commandes@maraichers.example.com · 081 00 00 03'],
  ['Grossiste Alimentaire du Nord', 'commandes@grossiste-nord.example.com · 081 00 00 04'],
]

// [nom, unité, stock, stock minimum, fournisseur (rang)]
const INGREDIENTS: [string, string, number, number, number][] = [
  ['Saumon fumé', 'kg', 6, 4, 1], ['Filet de bar', 'kg', 12, 6, 1], ['Crevettes', 'kg', 1, 2, 1],
  ['Suprême de volaille', 'kg', 15, 8, 0], ['Bœuf à carbonade', 'kg', 20, 10, 0], ['Terrine de campagne', 'kg', 5, 3, 0], ["Jambon d'Ardenne", 'kg', 4, 3, 0],
  ['Pommes de terre', 'kg', 40, 20, 2], ['Légumes de saison', 'kg', 25, 10, 2], ['Champignons', 'kg', 5, 3, 2], ['Salade', 'kg', 4, 2, 2],
  ['Concombre', 'kg', 3, 2, 2], ['Fruits de saison', 'kg', 8, 4, 2], ['Oignons', 'kg', 12, 6, 2], ['Herbes aromatiques', 'kg', 1, 0.5, 2],
  ['Crème fraîche', 'L', 10, 5, 3], ['Beurre', 'kg', 8, 4, 3], ['Farine', 'kg', 20, 10, 3], ['Sucre', 'kg', 15, 5, 3], ['Œufs', 'pièce', 120, 60, 3],
  ['Lait', 'L', 15, 8, 3], ['Fromages belges', 'kg', 6, 4, 3], ['Pain et blinis', 'pièce', 80, 50, 3], ['Chocolat', 'kg', 1, 2, 3],
  ['Eau minérale', 'L', 200, 100, 3], ['Sodas', 'L', 50, 60, 3], ['Bière brune', 'L', 30, 20, 3], ['Moutarde', 'kg', 2, 1, 3],
  ['Vin blanc', 'L', 10, 5, 3], ['Pâte feuilletée', 'kg', 5, 3, 3],
]

// produit → [complète ?, [ingrédient, quantité par portion][]]. Absent de la liste = aucune fiche (« Pièce montée (choux) »).
const RECIPES: Record<string, [boolean, [string, number][]]> = {
  'Assortiment de verrines froides': [true, [['Crème fraîche', 0.03], ['Concombre', 0.04], ['Crevettes', 0.02], ['Saumon fumé', 0.02]]],
  'Saumon fumé et blinis': [true, [['Saumon fumé', 0.06], ['Pain et blinis', 2], ['Crème fraîche', 0.02]]],
  'Terrine de campagne maison': [true, [['Terrine de campagne', 0.08], ['Pain et blinis', 1], ['Salade', 0.02]]],
  'Buffet froid classique': [true, [["Jambon d'Ardenne", 0.06], ['Salade', 0.05], ['Concombre', 0.04], ['Œufs', 0.5], ['Pain et blinis', 1.5], ['Fromages belges', 0.03]]],
  'Buffet froid prestige': [false, [['Saumon fumé', 0.08], ['Crevettes', 0.04]]], // incomplète : la cuisine doit terminer la fiche
  'Buffet chaud du terroir': [true, [['Bœuf à carbonade', 0.1], ['Pommes de terre', 0.15], ['Légumes de saison', 0.08], ['Oignons', 0.02]]],
  'Suprême de volaille, sauce aux champignons': [true, [['Suprême de volaille', 0.18], ['Champignons', 0.05], ['Crème fraîche', 0.04], ['Vin blanc', 0.03]]],
  'Filet de bar, beurre blanc': [true, [['Filet de bar', 0.18], ['Beurre', 0.03], ['Vin blanc', 0.04], ['Légumes de saison', 0.05]]],
  'Carbonade flamande': [true, [['Bœuf à carbonade', 0.2], ['Bière brune', 0.15], ['Oignons', 0.05], ['Moutarde', 0.005]]],
  'Gratin dauphinois': [true, [['Pommes de terre', 0.2], ['Crème fraîche', 0.05], ['Lait', 0.04]]],
  'Légumes de saison rôtis': [true, [['Légumes de saison', 0.15], ['Herbes aromatiques', 0.002]]],
  'Plateau de fromages belges': [true, [['Fromages belges', 0.08], ['Pain et blinis', 1]]],
  'Assortiment de mignardises': [true, [['Sucre', 0.02], ['Farine', 0.02], ['Œufs', 0.2], ['Chocolat', 0.01]]],
  'Tarte aux fruits de saison': [true, [['Farine', 0.04], ['Fruits de saison', 0.08], ['Beurre', 0.02], ['Sucre', 0.015]]],
  'Boissons softs et eaux': [true, [['Eau minérale', 0.3], ['Sodas', 0.25]]],
}

export function seedPurchasing(ctx: SeedContext): void {
  const { db, now } = ctx
  const supplierIds = SUPPLIERS.map(([name, contact]) => {
    const id = newId()
    db.prepare('INSERT INTO suppliers (id, name, contact) VALUES (?,?,?)').run(id, name, contact)
    return id
  })
  const ingredientIds = new Map<string, string>()
  for (const [name, unit, stock, min, supplier] of INGREDIENTS) {
    const id = newId()
    db.prepare('INSERT INTO ingredients (id, name, unit, stock, min_stock, supplier_id) VALUES (?,?,?,?,?,?)').run(id, name, unit, stock, min, supplierIds[supplier])
    ingredientIds.set(name, id)
  }
  for (const [product, [complete, lines]] of Object.entries(RECIPES)) {
    const p = ctx.products.get(product)!
    db.prepare('INSERT INTO recipes (product_id, complete, updated_at) VALUES (?,?,?)').run(p.id, complete ? 1 : 0, now)
    for (const [ingredient, qty] of lines) db.prepare('INSERT INTO recipe_ingredients (product_id, ingredient_id, quantity_per_portion) VALUES (?,?,?)').run(p.id, ingredientIds.get(ingredient)!, qty)
  }

  const kitchen = ctx.users.get('responsable_cuisine')!
  const { from, to } = defaultPeriod()
  // Un bon de commande déjà envoyé (liste générée il y a 2 jours) et des brouillons : la démo montre les trois états.
  const generated = generateOrders(db, from, to, kitchen)
  const sentId = generated.orders[0]?.id
  if (sentId) db.prepare("UPDATE purchase_orders SET status = 'envoye', sent_at = ? WHERE id = ?").run(now, sentId)

  // La dernière liste générée date « d'avant une modification de commande » : on y retire 12 portions d'un produit et une
  // préparation, pour que l'écran affiche d'emblée des écarts (« +12 portions de … »).
  const { plan } = planFor(db, from, to)
  const old: Snapshot = toSnapshot(plan)
  if (old.preparations.length > 1) {
    old.preparations[0] = { ...old.preparations[0], portions: Math.max(1, old.preparations[0].portions - 12) }
    old.preparations.pop()
  }
  db.prepare('DELETE FROM purchase_snapshots').run()
  db.prepare('INSERT INTO purchase_snapshots (id, period_start, period_end, generated_at, generated_by, payload) VALUES (?,?,?,?,?,?)').run(newId(), from, to, addDays(now.slice(0, 10), -1) + now.slice(10), kitchen, JSON.stringify(old))
}
