import { describe, expect, it } from 'vitest'
import { CSV_HEADER, computeInvoice, DEFAULT_VAT_RATES, formatInvoiceNumber, isValidInvoiceNumber, isValidVatRate, toWinbooksCsv } from './invoice'

const lines = [
  { label: 'Buffet chaud du terroir', category: 'Buffets', quantity: 60, unitPriceCents: 2800 },
  { label: 'Boissons softs et eaux', category: 'Boissons', quantity: 60, unitPriceCents: 350 },
  { label: 'Tarte aux fruits de saison', category: 'Desserts', quantity: 60, unitPriceCents: 420 },
]

describe('US8 : calcul de la facture avec TVA par catégorie', () => {
  const inv = computeInvoice(lines, DEFAULT_VAT_RATES)
  it('totalise chaque ligne hors TVA, avec les quantités et prix finaux', () => {
    expect(inv.lines.map((l) => l.totalCents)).toEqual([168000, 21000, 25200])
    expect(inv.totalExclCents).toBe(214200)
  })
  it('ventile la TVA par taux (12 % sur les plats, 21 % sur les boissons)', () => {
    expect(inv.vat).toEqual([
      { rate: 12, baseCents: 193200, vatCents: 23184 },
      { rate: 21, baseCents: 21000, vatCents: 4410 },
    ])
    expect(inv.totalVatCents).toBe(27594)
    expect(inv.totalInclCents).toBe(241794)
  })
  it('la TVA est configurable : un autre taux change le total', () => {
    const other = computeInvoice(lines, { ...DEFAULT_VAT_RATES, Buffets: 6, Desserts: 6 })
    expect(other.vat.map((v) => v.rate)).toEqual([6, 21])
    expect(other.totalInclCents).toBeLessThan(inv.totalInclCents)
  })
  it('une catégorie inconnue prend le taux normal (21 %)', () => {
    expect(computeInvoice([{ label: 'X', category: 'Inconnue', quantity: 1, unitPriceCents: 1000 }], {}).vat).toEqual([{ rate: 21, baseCents: 1000, vatCents: 210 }])
  })
  it('arrondit au centime sans erreur de virgule flottante', () => {
    expect(computeInvoice([{ label: 'X', category: 'Boissons', quantity: 3, unitPriceCents: 333 }], DEFAULT_VAT_RATES).totalExclCents).toBe(999)
    expect(computeInvoice([{ label: 'X', category: 'Boissons', quantity: 0.5, unitPriceCents: 1001 }], DEFAULT_VAT_RATES).totalExclCents).toBe(501)
  })
})

describe('US8 : numéro de facture et taux', () => {
  it('séquence annuelle FA-AAAA-NNNN', () => {
    expect(formatInvoiceNumber(2026, 7)).toBe('FA-2026-0007')
    expect(isValidInvoiceNumber('FA-2026-0007')).toBe(true)
    expect(isValidInvoiceNumber('2026-7')).toBe(false)
  })
  it('un taux de TVA doit rester entre 0 et 100 %', () => {
    expect(isValidVatRate(0)).toBe(true)
    expect(isValidVatRate(21)).toBe(true)
    expect(isValidVatRate(-1)).toBe(false)
    expect(isValidVatRate(120)).toBe(false)
    expect(isValidVatRate(Number.NaN)).toBe(false)
  })
})

describe('US8 : export CSV de type Winbooks (fictif)', () => {
  const inv = computeInvoice(lines, DEFAULT_VAT_RATES)
  const csv = toWinbooksCsv([{ number: 'FA-2026-0001', issuedOn: '2026-11-04', customer: 'Colin Menuiserie', totals: inv }])
  const rows = csv.trim().split('\r\n')
  it('commence par l’en-tête et contient une écriture équilibrée par facture', () => {
    expect(rows[0]).toBe(CSV_HEADER)
    const num = (s: string) => Number(s.replace(',', '.') || 0)
    const debit = rows.slice(1).reduce((s, r) => s + num(r.split(';')[5]), 0)
    const credit = rows.slice(1).reduce((s, r) => s + num(r.split(';')[6]), 0)
    expect(debit).toBeCloseTo(credit, 2)
    expect(debit).toBeCloseTo(2417.94, 2)
  })
  it('utilise la virgule décimale et les dates JJ/MM/AAAA', () => {
    expect(rows[1]).toBe('VEN;FA-2026-0001;04/11/2026;400000;Client Colin Menuiserie;2417,94;;')
    expect(rows[2]).toBe('VEN;FA-2026-0001;04/11/2026;700012;Ventes TVA 12 %;;1932,00;12')
  })
})
