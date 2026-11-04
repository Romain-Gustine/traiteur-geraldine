import { Router } from 'express'
import { daysBetween } from '../../src/domain/dates.ts'
import { NON_PREPARED_CATEGORIES, diffPlans, recipeIssue, toSnapshot } from '../../src/domain/purchasing.ts'
import { KITCHEN, requireRole } from '../auth.ts'
import type { Db } from '../db.ts'
import { nowIso } from '../db.ts'
import { defaultPeriod, generateOrders, lastSnapshot, loadIngredients, loadRecipes, planFor } from '../purchasing.ts'
import { audit } from '../repo.ts'

const DATE = /^\d{4}-\d{2}-\d{2}$/

// US9 : production et achats, réservés au responsable cuisine et à l'administrateur. Aucun prix : ni prix de vente, ni coût.
export function purchasingRoutes(db: Db) {
  const r = Router()
  r.use(requireRole(...KITCHEN))

  const period = (q: Record<string, unknown>): { from: string; to: string } | { error: string } => {
    const def = defaultPeriod()
    const from = DATE.test(String(q.from)) ? String(q.from) : def.from
    const to = DATE.test(String(q.to)) ? String(q.to) : q.from && DATE.test(String(q.from)) ? from : def.to
    if (to < from) return { error: 'La date de fin ne peut pas être avant la date de début.' }
    if (daysBetween(from, to) > 62) return { error: 'La période est trop longue (62 jours au maximum).' }
    return { from, to }
  }
  const supplierName = new Map<string, string>()
  const suppliers = () => {
    if (supplierName.size === 0) for (const s of db.prepare('SELECT id, name FROM suppliers').all() as { id: string; name: string }[]) supplierName.set(s.id, s.name)
    return supplierName
  }

  // Préparations et achats d'une date ou d'une période, calculés à partir des dossiers Commandé et En cours.
  r.get('/plan', (req, res) => {
    const p = period(req.query)
    if ('error' in p) return void res.status(422).json({ error: p.error })
    const { plan, events } = planFor(db, p.from, p.to)
    const last = lastSnapshot(db, p.from, p.to)
    const names = suppliers()
    res.json({
      from: p.from,
      to: p.to,
      events,
      preparations: plan.preparations,
      blocked: plan.blocked,
      purchases: plan.purchases.map((x) => ({ ...x, supplier: x.supplierId ? (names.get(x.supplierId) ?? null) : null })),
      belowMinimum: plan.belowMinimum.map((i) => ({ id: i.id, name: i.name, unit: i.unit, stock: i.stock, minStock: i.minStock })),
      lastGenerated: last ? { at: last.generatedAt, differences: diffPlans(last.snapshot, toSnapshot(plan)) } : null,
    })
  })

  // « Générer les bons de commande » : un bon par fournisseur, sans ressaisie.
  r.post('/orders/generate', (req, res) => {
    const p = period(req.body ?? {})
    if ('error' in p) return void res.status(422).json({ error: p.error })
    const result = generateOrders(db, p.from, p.to, req.user!.id)
    if (result.orders.length === 0) return void res.status(409).json({ error: 'Rien à acheter sur cette période : le stock couvre les besoins calculés.', blocked: result.plan.blocked })
    res.status(201).json({ orders: result.orders, blocked: result.plan.blocked })
  })

  r.get('/orders', (_req, res) => {
    const rows = db
      .prepare(
        `SELECT o.id, o.number, o.status, o.period_start, o.period_end, o.created_at, o.sent_at, s.name AS supplier,
                (SELECT COUNT(*) FROM purchase_order_lines l WHERE l.order_id = o.id) AS lines
         FROM purchase_orders o JOIN suppliers s ON s.id = o.supplier_id ORDER BY o.created_at DESC, o.number DESC LIMIT 100`,
      )
      .all() as { id: string; number: string; status: string; period_start: string; period_end: string; created_at: string; sent_at: string | null; supplier: string; lines: number }[]
    res.json(rows.map((o) => ({ id: o.id, number: o.number, status: o.status, periodStart: o.period_start, periodEnd: o.period_end, createdAt: o.created_at, sentAt: o.sent_at, supplier: o.supplier, lines: o.lines })))
  })

  r.get('/orders/:id', (req, res) => {
    const o = db.prepare('SELECT o.*, s.name AS supplier, s.contact FROM purchase_orders o JOIN suppliers s ON s.id = o.supplier_id WHERE o.id = ?').get(req.params.id) as
      | { id: string; number: string; status: string; period_start: string; period_end: string; created_at: string; sent_at: string | null; supplier: string; contact: string | null }
      | undefined
    if (!o) return void res.status(404).json({ error: 'Bon de commande introuvable.' })
    const lines = db.prepare('SELECT i.name, i.unit, l.quantity FROM purchase_order_lines l JOIN ingredients i ON i.id = l.ingredient_id WHERE l.order_id = ? ORDER BY i.name').all(o.id) as { name: string; unit: string; quantity: number }[]
    res.json({ id: o.id, number: o.number, status: o.status, periodStart: o.period_start, periodEnd: o.period_end, createdAt: o.created_at, sentAt: o.sent_at, supplier: o.supplier, contact: o.contact, lines })
  })

  r.post('/orders/:id/send', (req, res) => {
    const o = db.prepare('SELECT id, status FROM purchase_orders WHERE id = ?').get(req.params.id) as { id: string; status: string } | undefined
    if (!o) return void res.status(404).json({ error: 'Bon de commande introuvable.' })
    if (o.status !== 'brouillon') return void res.status(409).json({ error: 'Ce bon de commande a déjà été envoyé.' })
    db.prepare("UPDATE purchase_orders SET status = 'envoye', sent_at = ? WHERE id = ?").run(nowIso(), o.id)
    res.json({ ok: true })
  })

  // ----- Stock des ingrédients -----
  r.get('/ingredients', (_req, res) => {
    const names = suppliers()
    res.json(loadIngredients(db).map((i) => ({ id: i.id, name: i.name, unit: i.unit, stock: i.stock, minStock: i.minStock, supplier: i.supplierId ? (names.get(i.supplierId) ?? null) : null, belowMin: i.stock < i.minStock })))
  })

  r.put('/ingredients/:id', (req, res) => {
    const stock = Number(req.body?.stock)
    const min = Number(req.body?.minStock)
    if (!Number.isFinite(stock) || stock < 0 || !Number.isFinite(min) || min < 0) return void res.status(422).json({ error: 'Indiquez un stock et un stock minimum de 0 ou plus.' })
    const before = db.prepare('SELECT stock, min_stock FROM ingredients WHERE id = ?').get(req.params.id) as { stock: number; min_stock: number } | undefined
    if (!before) return void res.status(404).json({ error: 'Ingrédient introuvable.' })
    db.transaction(() => {
      db.prepare('UPDATE ingredients SET stock = ?, min_stock = ? WHERE id = ?').run(stock, min, req.params.id)
      audit(db, 'ingredients', String(req.params.id), null, 'stock', before.stock, stock, req.user!.id)
      audit(db, 'ingredients', String(req.params.id), null, 'stock_minimum', before.min_stock, min, req.user!.id)
    })()
    res.json({ ok: true })
  })

  // ----- Fiches recettes -----
  r.get('/recipes', (_req, res) => {
    const recipes = loadRecipes(db)
    const ingr = new Map(loadIngredients(db).map((i) => [i.id, i]))
    const products = db.prepare('SELECT id, name, category FROM products WHERE active = 1 ORDER BY category, name').all() as { id: string; name: string; category: string }[]
    res.json(
      products.map((p) => {
        const rec = recipes.get(p.id)
        const prepared = !NON_PREPARED_CATEGORIES.includes(p.category)
        const issue = prepared ? recipeIssue(p.name, rec) : null
        return {
          productId: p.id, name: p.name, category: p.category, prepared, complete: prepared && !issue, issue,
          lines: (rec?.lines ?? []).map((l) => ({ ingredientId: l.ingredientId, name: ingr.get(l.ingredientId)?.name ?? '?', unit: ingr.get(l.ingredientId)?.unit ?? '', quantityPerPortion: l.quantityPerPortion })),
          markedComplete: rec?.complete ?? false,
        }
      }),
    )
  })

  r.put('/recipes/:productId', (req, res) => {
    const productId = String(req.params.productId)
    if (!db.prepare('SELECT 1 FROM products WHERE id = ?').get(productId)) return void res.status(404).json({ error: 'Produit introuvable.' })
    const complete = req.body?.complete === true
    const lines = (Array.isArray(req.body?.lines) ? req.body.lines : []) as { ingredientId: string; quantityPerPortion: number }[]
    const seen = new Set<string>()
    for (const l of lines) {
      if (!db.prepare('SELECT 1 FROM ingredients WHERE id = ?').get(l.ingredientId)) return void res.status(422).json({ error: 'Un des ingrédients n’existe pas.' })
      if (!(Number(l.quantityPerPortion) > 0)) return void res.status(422).json({ error: 'Indiquez une quantité par portion supérieure à 0 pour chaque ingrédient.' })
      if (seen.has(l.ingredientId)) return void res.status(422).json({ error: 'Un ingrédient ne peut figurer qu’une fois dans la recette.' })
      seen.add(l.ingredientId)
    }
    if (complete && lines.length === 0) return void res.status(422).json({ error: 'Une recette complète doit contenir au moins un ingrédient.' })
    db.transaction(() => {
      db.prepare('INSERT INTO recipes (product_id, complete, updated_at) VALUES (?,?,?) ON CONFLICT (product_id) DO UPDATE SET complete = excluded.complete, updated_at = excluded.updated_at').run(productId, complete ? 1 : 0, nowIso())
      db.prepare('DELETE FROM recipe_ingredients WHERE product_id = ?').run(productId)
      for (const l of lines) db.prepare('INSERT INTO recipe_ingredients (product_id, ingredient_id, quantity_per_portion) VALUES (?,?,?)').run(productId, l.ingredientId, Number(l.quantityPerPortion))
      audit(db, 'recipes', productId, null, 'recette', null, complete ? `complète (${lines.length} ingrédients)` : `incomplète (${lines.length} ingrédients)`, req.user!.id)
    })()
    res.json({ ok: true })
  })

  return r
}
