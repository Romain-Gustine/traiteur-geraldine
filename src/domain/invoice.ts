// US8 : calcul d'une facture (TVA par catégorie de produit), numérotation et export comptable. Règles pures, en centimes entiers.

// US8-3 (valeurs par défaut À CONFIRMER avec le comptable, voir docs/hypotheses.md) : TVA par catégorie de produit.
export const DEFAULT_VAT_RATES: Record<string, number> = {
  'Entrées froides': 12,
  Buffets: 12,
  'Plats chauds': 12,
  Accompagnements: 12,
  Fromages: 12,
  Desserts: 12,
  Boissons: 21,
  Service: 21,
  Livraison: 21,
}
export const FALLBACK_VAT_RATE = 21 // catégorie inconnue : taux normal

export type InvoiceLineInput = { label: string; category: string; quantity: number; unitPriceCents: number }
export type InvoiceLine = InvoiceLineInput & { vatRate: number; totalCents: number } // totalCents = hors TVA
export type VatTotal = { rate: number; baseCents: number; vatCents: number }
export type InvoiceTotals = { lines: InvoiceLine[]; vat: VatTotal[]; totalExclCents: number; totalVatCents: number; totalInclCents: number }

// US8-2 : quantités et prix FINAUX (après modifications US6), TVA calculée par catégorie.
export function computeInvoice(lines: readonly InvoiceLineInput[], vatRates: Record<string, number>): InvoiceTotals {
  const priced: InvoiceLine[] = lines.map((l) => ({ ...l, vatRate: vatRates[l.category] ?? FALLBACK_VAT_RATE, totalCents: Math.round(l.quantity * l.unitPriceCents) }))
  const byRate = new Map<number, number>()
  for (const l of priced) byRate.set(l.vatRate, (byRate.get(l.vatRate) ?? 0) + l.totalCents)
  const vat = [...byRate.entries()].sort((a, b) => a[0] - b[0]).map(([rate, baseCents]) => ({ rate, baseCents, vatCents: Math.round((baseCents * rate) / 100) }))
  const totalExclCents = vat.reduce((s, v) => s + v.baseCents, 0)
  const totalVatCents = vat.reduce((s, v) => s + v.vatCents, 0)
  return { lines: priced, vat, totalExclCents, totalVatCents, totalInclCents: totalExclCents + totalVatCents }
}

// US8-2 : numéro de facture attribué par le serveur, séquence annuelle FA-AAAA-NNNN.
export const formatInvoiceNumber = (year: number, n: number): string => `FA-${year}-${String(n).padStart(4, '0')}`
export const isValidInvoiceNumber = (s: string): boolean => /^FA-\d{4}-\d{4,}$/.test(s)

// US8-3 : un taux de TVA valide est compris entre 0 et 100 %.
export const isValidVatRate = (n: number): boolean => Number.isFinite(n) && n >= 0 && n <= 100

const dec = (cents: number) => (cents / 100).toFixed(2).replace('.', ',')
const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`

export type ExportableInvoice = { number: string; issuedOn: string; customer: string; totals: Pick<InvoiceTotals, 'vat' | 'totalInclCents'> }

// US8-6 : export CSV de type Winbooks (FICTIF dans le prototype). Une écriture de vente par facture :
// client au débit, ventes par taux de TVA et TVA collectée au crédit. Séparateur « ; », décimale « , », dates JJ/MM/AAAA.
// À valider avec le client : Winbooks reste-t-il l'outil, et quel format d'import ? (docs/hypotheses.md)
export const CSV_HEADER = 'Journal;Piece;Date;Compte;Libelle;Debit;Credit;CodeTVA'
export function toWinbooksCsv(invoices: readonly ExportableInvoice[]): string {
  const rows: string[] = [CSV_HEADER]
  for (const inv of invoices) {
    const d = dmy(inv.issuedOn)
    rows.push(['VEN', inv.number, d, '400000', `Client ${inv.customer}`, dec(inv.totals.totalInclCents), '', ''].join(';'))
    for (const v of inv.totals.vat) {
      rows.push(['VEN', inv.number, d, `7000${String(v.rate).padStart(2, '0')}`, `Ventes TVA ${v.rate} %`, '', dec(v.baseCents), String(v.rate)].join(';'))
      if (v.vatCents !== 0) rows.push(['VEN', inv.number, d, '451000', `TVA collectée ${v.rate} %`, '', dec(v.vatCents), ''].join(';'))
    }
  }
  return rows.join('\r\n') + '\r\n'
}
