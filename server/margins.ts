// 6.6 : coût de revient et marge d'un dossier. Les coûts ne sortent que par les routes réservées à admin_ceo.
import { marginOf, type Margin } from '../src/domain/margin.ts'
import type { Db } from './db.ts'

export function eventMargin(db: Db, eventId: string): Margin {
  const rows = db
    .prepare(
      `SELECT l.id, l.quantity, COALESCE(p.unit_price_cents, 0) AS price, COALESCE(c.unit_cost_cents, 0) AS cost FROM quote_lines l
       LEFT JOIN quote_line_prices p ON p.quote_line_id = l.id LEFT JOIN product_costs c ON c.product_id = l.product_id WHERE l.event_id = ?`,
    )
    .all(eventId) as { id: string; quantity: number; price: number; cost: number }[]
  return marginOf(rows.map((r) => ({ id: r.id, quantity: r.quantity, unitPrice: r.price / 100, unitCost: r.cost / 100 })))
}
