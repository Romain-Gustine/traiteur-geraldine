// Calculs du devis (US12-3). Les montants sont calculés en centimes entiers pour éviter les erreurs d'arrondi.

export type QuoteLineInput = { quantity: number; unitPrice: number }

const toCents = (euros: number): number => Math.round(euros * 100)

// US12-3 : sous-total d'une ligne, en euros arrondis au centime.
export function lineSubtotal(line: QuoteLineInput): number {
  return Math.round(line.quantity * toCents(line.unitPrice)) / 100
}

// US12-3 : total du devis.
export function quoteTotal(lines: readonly QuoteLineInput[]): number {
  const cents = lines.reduce((sum, l) => sum + Math.round(l.quantity * toCents(l.unitPrice)), 0)
  return cents / 100
}

// US12-3 : une ligne est valide si quantité > 0 et prix >= 0.
export function isValidLine(line: QuoteLineInput): boolean {
  return Number.isFinite(line.quantity) && line.quantity > 0 && Number.isFinite(line.unitPrice) && line.unitPrice >= 0
}
