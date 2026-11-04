import { Router } from 'express'
import { checkPriceRange } from '../../src/domain/pricing.ts'
import { PRICE_EDITORS, requireRole } from '../auth.ts'
import type { Db } from '../db.ts'
import { audit } from '../repo.ts'

type Row = { id: string; name: string; category: string; unit: string; sale_price_cents: number; min_price_cents: number }

// US4B-1 : catalogue et prix (vente + minimum). Réservé à admin_ceo et responsable_cuisine ;
// le prix minimum n'est renvoyé à aucun autre rôle par cette route.
export function pricingRoutes(db: Db) {
  const r = Router()
  r.use(requireRole(...PRICE_EDITORS))

  const toItem = (p: Row) => ({ id: p.id, name: p.name, category: p.category, unit: p.unit, salePrice: p.sale_price_cents / 100, minPrice: p.min_price_cents / 100 })
  const SQL = 'SELECT p.id, p.name, p.category, p.unit, pp.sale_price_cents, pp.min_price_cents FROM products p JOIN product_prices pp ON pp.product_id = p.id'

  r.get('/', (_req, res) => {
    res.json((db.prepare(`${SQL} WHERE p.active = 1 ORDER BY p.category, p.name`).all() as Row[]).map(toItem))
  })

  r.put('/:productId', (req, res) => {
    const before = db.prepare(`${SQL} WHERE p.id = ?`).get(req.params.productId) as Row | undefined
    if (!before) return void res.status(404).json({ error: 'Produit introuvable.' })
    const sale = Number(req.body?.salePrice)
    const min = Number(req.body?.minPrice)
    const check = checkPriceRange(sale, min)
    if (!check.ok) return void res.status(422).json({ error: check.reason })
    const saleCents = Math.round(sale * 100)
    const minCents = Math.round(min * 100)
    db.transaction(() => {
      db.prepare('UPDATE product_prices SET sale_price_cents = ?, min_price_cents = ? WHERE product_id = ?').run(saleCents, minCents, before.id)
      audit(db, 'product_prices', before.id, null, 'sale_price', before.sale_price_cents / 100, saleCents / 100, req.user!.id)
      audit(db, 'product_prices', before.id, null, 'min_price', before.min_price_cents / 100, minCents / 100, req.user!.id)
    })()
    res.json(toItem(db.prepare(`${SQL} WHERE p.id = ?`).get(before.id) as Row))
  })

  // Historique des changements de prix, tous produits confondus (les plus récents d'abord).
  r.get('/history', (_req, res) => {
    const rows = db
      .prepare(
        `SELECT a.id, p.name AS product, a.field, a.old_value, a.new_value, a.changed_at, u.first_name, u.last_name
         FROM audit_log a JOIN products p ON p.id = a.record_id LEFT JOIN users u ON u.id = a.changed_by
         WHERE a.table_name = 'product_prices' ORDER BY a.changed_at DESC, a.id DESC LIMIT 100`,
      )
      .all() as { id: number; product: string; field: string; old_value: string | null; new_value: string | null; changed_at: string; first_name: string | null; last_name: string | null }[]
    res.json(rows.map((a) => ({ id: a.id, product: a.product, field: a.field, oldValue: a.old_value, newValue: a.new_value, changedAt: a.changed_at, changedBy: a.first_name ? `${a.first_name} ${a.last_name}` : null })))
  })

  return r
}
