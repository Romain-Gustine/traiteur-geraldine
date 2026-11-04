import { Router } from 'express'
import type { Db } from '../db.ts'
import { FINANCE, requireRole } from '../auth.ts'

// Catalogue : lisible par tout utilisateur connecté, MAIS le prix n'est ajouté que pour les rôles habilités.
// Un rôle terrain reçoit donc des produits sans aucun champ de prix (la donnée n'est même pas lue).
export function productRoutes(db: Db) {
  const r = Router()
  r.use(requireRole('admin_ceo', 'commercial', 'rh_logistique', 'responsable_cuisine', 'maitre_hotel', 'employe_terrain', 'facturation'))

  r.get('/', (req, res) => {
    const withPrices = FINANCE.includes(req.user!.role)
    const rows = (withPrices
      ? db.prepare('SELECT p.id, p.name, p.category, p.unit, pp.sale_price_cents FROM products p LEFT JOIN product_prices pp ON pp.product_id = p.id WHERE p.active = 1 ORDER BY p.category, p.name').all()
      : db.prepare('SELECT id, name, category, unit FROM products WHERE active = 1 ORDER BY category, name').all()) as {
      id: string; name: string; category: string; unit: string; sale_price_cents?: number | null
    }[]
    res.json(rows.map((p) => ({ id: p.id, name: p.name, category: p.category, unit: p.unit, ...(withPrices ? { salePrice: p.sale_price_cents == null ? null : p.sale_price_cents / 100 } : {}) })))
  })

  return r
}
