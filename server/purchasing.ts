// US9 : lecture des besoins en base, calcul (règles pures de src/domain/purchasing.ts), génération des bons de commande.
import { addDays } from '../src/domain/dates.ts'
import { TIME_ZONE, todayIso } from '../src/domain/format.ts'
import {
  computePurchasing,
  formatOrderNumber,
  toSnapshot,
  type Ingredient,
  type NeedLine,
  type Plan,
  type Recipe,
  type Snapshot,
} from '../src/domain/purchasing.ts'
import type { Db } from './db.ts'
import { newId, nowIso } from './db.ts'

export type PlanEvent = { id: string; reference: string; date: string; guests: number | null }

// Période par défaut : aujourd'hui et les 7 jours suivants.
export const defaultPeriod = (): { from: string; to: string } => ({ from: todayIso(), to: addDays(todayIso(), 7) })

export function loadIngredients(db: Db): Ingredient[] {
  return (db.prepare('SELECT id, name, unit, stock, min_stock, supplier_id FROM ingredients ORDER BY name').all() as { id: string; name: string; unit: string; stock: number; min_stock: number; supplier_id: string | null }[]).map((r) => ({
    id: r.id, name: r.name, unit: r.unit, stock: r.stock, minStock: r.min_stock, supplierId: r.supplier_id,
  }))
}

export function loadRecipes(db: Db): Map<string, Recipe> {
  const map = new Map<string, Recipe>()
  for (const r of db.prepare('SELECT product_id, complete FROM recipes').all() as { product_id: string; complete: number }[]) map.set(r.product_id, { productId: r.product_id, complete: r.complete === 1, lines: [] })
  for (const l of db.prepare('SELECT product_id, ingredient_id, quantity_per_portion FROM recipe_ingredients').all() as { product_id: string; ingredient_id: string; quantity_per_portion: number }[]) {
    const r = map.get(l.product_id) ?? { productId: l.product_id, complete: false, lines: [] }
    r.lines.push({ ingredientId: l.ingredient_id, quantityPerPortion: l.quantity_per_portion })
    map.set(l.product_id, r)
  }
  return map
}

// Dossiers Commandé ou En cours de la période, et leurs lignes de devis (quantités seulement : aucun prix n'est lu).
export function planFor(db: Db, from: string, to: string): { plan: Plan; events: PlanEvent[] } {
  const events = (db.prepare("SELECT id, reference, event_date, guest_count FROM events WHERE status IN ('commande','en_cours') AND event_date BETWEEN ? AND ? ORDER BY event_date, start_time").all(from, to) as { id: string; reference: string; event_date: string; guest_count: number | null }[]).map((e) => ({ id: e.id, reference: e.reference, date: e.event_date, guests: e.guest_count }))
  const needs = db
    .prepare(
      `SELECT l.event_id, l.product_id, p.name, p.category, l.quantity FROM quote_lines l
       JOIN products p ON p.id = l.product_id JOIN events e ON e.id = l.event_id
       WHERE e.status IN ('commande','en_cours') AND e.event_date BETWEEN ? AND ?`,
    )
    .all(from, to) as { event_id: string; product_id: string; name: string; category: string; quantity: number }[]
  const lines: NeedLine[] = needs.map((n) => ({ eventId: n.event_id, productId: n.product_id, productName: n.name, category: n.category, portions: n.quantity }))
  return { plan: computePurchasing(lines, loadRecipes(db), loadIngredients(db)), events }
}

export function lastSnapshot(db: Db, from: string, to: string): { snapshot: Snapshot; generatedAt: string } | null {
  const row = db.prepare('SELECT payload, generated_at FROM purchase_snapshots WHERE period_start = ? AND period_end = ? ORDER BY generated_at DESC, rowid DESC LIMIT 1').get(from, to) as { payload: string; generated_at: string } | undefined
  return row ? { snapshot: JSON.parse(row.payload) as Snapshot, generatedAt: row.generated_at } : null
}

function nextOrderNumber(db: Db): string {
  const year = Number(new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric' }).format(new Date()))
  db.prepare('INSERT INTO purchase_order_counters (year, last_value) VALUES (?, 1) ON CONFLICT (year) DO UPDATE SET last_value = last_value + 1').run(year)
  return formatOrderNumber(year, (db.prepare('SELECT last_value FROM purchase_order_counters WHERE year = ?').get(year) as { last_value: number }).last_value)
}

// « Générer les bons de commande » : un bon par fournisseur, sans ressaisie (quantités à acheter de la liste), en brouillon.
// La liste générée est mémorisée pour afficher les écarts après une modification de commande. Renvoie les bons créés.
export function generateOrders(db: Db, from: string, to: string, userId: string | null): { orders: { id: string; number: string; supplier: string; lines: number }[]; plan: Plan } {
  return db.transaction(() => {
    const { plan } = planFor(db, from, to)
    const bySupplier = new Map<string, typeof plan.purchases>()
    for (const p of plan.purchases) {
      if (p.toBuy <= 0 || !p.supplierId) continue
      bySupplier.set(p.supplierId, [...(bySupplier.get(p.supplierId) ?? []), p])
    }
    const now = nowIso()
    const orders: { id: string; number: string; supplier: string; lines: number }[] = []
    for (const [supplierId, lines] of bySupplier) {
      const id = newId()
      const number = nextOrderNumber(db)
      db.prepare("INSERT INTO purchase_orders (id, number, supplier_id, status, period_start, period_end, created_by, created_at) VALUES (?,?,?,'brouillon',?,?,?,?)").run(id, number, supplierId, from, to, userId, now)
      for (const l of lines) db.prepare('INSERT INTO purchase_order_lines (id, order_id, ingredient_id, quantity) VALUES (?,?,?,?)').run(newId(), id, l.ingredientId, l.toBuy)
      orders.push({ id, number, supplier: (db.prepare('SELECT name FROM suppliers WHERE id = ?').get(supplierId) as { name: string }).name, lines: lines.length })
    }
    db.prepare('INSERT INTO purchase_snapshots (id, period_start, period_end, generated_at, generated_by, payload) VALUES (?,?,?,?,?,?)').run(newId(), from, to, now, userId, JSON.stringify(toSnapshot(plan)))
    return { orders, plan }
  })()
}
