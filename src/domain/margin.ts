// 6.6 : coût de revient (fictif), marge et interdiction de vendre à perte. Coûts et marges : visibles du CEO seulement.
// Calculs en centimes entiers.
const cents = (euros: number): number => Math.round(euros * 100)

export type CostedLine = { id: string; quantity: number; unitPrice: number; unitCost: number }
export type Margin = { total: number; cost: number; margin: number; marginPct: number | null; offeredCost: number; lines: { id: string; cost: number; margin: number }[] }

export const isOffered = (l: { unitPrice: number }): boolean => cents(l.unitPrice) === 0

export function marginOf(lines: readonly CostedLine[]): Margin {
  const rows = lines.map((l) => {
    const total = Math.round(l.quantity * cents(l.unitPrice))
    const cost = Math.round(l.quantity * cents(l.unitCost))
    return { id: l.id, total, cost, offered: isOffered(l) }
  })
  const total = rows.reduce((s, r) => s + r.total, 0)
  const cost = rows.reduce((s, r) => s + r.cost, 0)
  return {
    total: total / 100, cost: cost / 100, margin: (total - cost) / 100, marginPct: total === 0 ? null : Math.round(((total - cost) / total) * 100),
    offeredCost: rows.filter((r) => r.offered).reduce((s, r) => s + r.cost, 0) / 100,
    lines: rows.map((r) => ({ id: r.id, cost: r.cost / 100, margin: (r.total - r.cost) / 100 })),
  }
}

// La vente à perte est interdite sur l'ENSEMBLE du devis : une ligne offerte passe si le reste la compense.
export const isSoldAtLoss = (m: Pick<Margin, 'total' | 'cost'>): boolean => cents(m.total) < cents(m.cost)
