import { describe, expect, it } from 'vitest'
import { checkHoursFilled, checkMinimumPrices, checkQuoteNotEmpty, validateOrder, type OrderCheck, type OrderContext } from './orderValidation'
import { checkPriceRange, linePriceStatus, type PricedLine } from './pricing'

const line = (over: Partial<PricedLine> = {}): PricedLine => ({ id: 'l1', label: 'Buffet chaud du terroir', unitPrice: 28, minPrice: 22.5, override: null, ...over })
const ctx = (lines: PricedLine[], event: OrderContext['event'] = { startTime: '12:00', endTime: '16:00' }): OrderContext => ({ event, lines })

describe('US4B-1 prix minimum ≤ prix de vente', () => {
  it('accepte un minimum inférieur ou égal au prix de vente', () => {
    expect(checkPriceRange(10, 8)).toEqual({ ok: true })
    expect(checkPriceRange(10, 10)).toEqual({ ok: true })
  })
  it('refuse un minimum supérieur au prix de vente, avec un message qui dit quoi faire', () => {
    const r = checkPriceRange(10, 10.01)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toContain('ne peut pas dépasser le prix de vente')
  })
  it('refuse des prix négatifs ou invalides', () => {
    expect(checkPriceRange(-1, 0).ok).toBe(false)
    expect(checkPriceRange(NaN, 1).ok).toBe(false)
  })
})

describe('US4B-2 / US4B-3 situation d’une ligne', () => {
  it('ok au minimum exact ou au-dessus', () => {
    expect(linePriceStatus(line({ unitPrice: 22.5 }))).toBe('ok')
    expect(linePriceStatus(line({ unitPrice: 30 }))).toBe('ok')
  })
  it('sous le minimum sans dérogation', () => {
    expect(linePriceStatus(line({ unitPrice: 21 }))).toBe('below_min')
  })
  it('dérogation valide : accordée pour exactement ce prix', () => {
    expect(linePriceStatus(line({ unitPrice: 21, override: { status: 'accordee', price: 21 } }))).toBe('waived')
  })
  it('la dérogation tombe si le prix de la ligne change', () => {
    expect(linePriceStatus(line({ unitPrice: 20, override: { status: 'accordee', price: 21 } }))).toBe('below_min')
  })
  it('une dérogation seulement demandée ne débloque rien', () => {
    expect(linePriceStatus(line({ unitPrice: 21, override: { status: 'demandee', price: 21 } }))).toBe('requested')
  })
  it('pas d’erreur d’arrondi sur les centimes (0,1 + 0,2)', () => {
    expect(linePriceStatus(line({ unitPrice: 0.1 + 0.2, minPrice: 0.3 }))).toBe('ok')
  })
})

describe('contrôle « le devis contient au moins une ligne »', () => {
  it('OK avec une ligne', () => {
    expect(checkQuoteNotEmpty.run(ctx([line()]))).toEqual({ ok: true })
  })
  it('bloque un devis vide avec le motif « Le devis ne contient aucune ligne »', () => {
    const r = checkQuoteNotEmpty.run(ctx([]))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toBe('Le devis ne contient aucune ligne')
  })
  it('fait partie de ORDER_CHECKS', () => {
    expect(validateOrder(ctx([])).blockers.map((b) => b.check)).toEqual(['devis_vide'])
  })
})

describe('contrôle « horaires renseignés »', () => {
  it('OK si début et fin sont renseignés', () => {
    expect(checkHoursFilled.run(ctx([]))).toEqual({ ok: true })
  })
  it.each([
    [{ startTime: null, endTime: '16:00' }, 'l’heure de début'],
    [{ startTime: '12:00', endTime: null }, 'l’heure de fin'],
    [{ startTime: null, endTime: null }, 'l’heure de début et l’heure de fin'],
  ])('bloque avec un motif en français (%j)', (event, expected) => {
    const r = checkHoursFilled.run(ctx([], event))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toContain(expected)
  })
})

describe('contrôle « aucune ligne sous le prix minimum »', () => {
  it('OK si toutes les lignes respectent le minimum', () => {
    expect(checkMinimumPrices.run(ctx([line(), line({ id: 'l2' })]))).toEqual({ ok: true })
  })
  it('OK avec une dérogation accordée valide', () => {
    expect(checkMinimumPrices.run(ctx([line({ unitPrice: 21, override: { status: 'accordee', price: 21 } })]))).toEqual({ ok: true })
  })
  it('bloque et liste les lignes concernées avec le minimum', () => {
    const r = checkMinimumPrices.run(ctx([line({ unitPrice: 21 }), line({ id: 'l2', label: 'Gratin', unitPrice: 5, minPrice: 2.5 }), line({ id: 'l3', label: 'Saumon', unitPrice: 6.5, minPrice: 7.1 })]))
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.reason).toContain('2 lignes')
      expect(r.details).toHaveLength(2)
      expect(r.details![0]).toContain('Buffet chaud du terroir')
      expect(r.details![0]).toContain('22,50')
    }
  })
  it('bloque quand la dérogation est tombée (prix modifié depuis)', () => {
    expect(checkMinimumPrices.run(ctx([line({ unitPrice: 20, override: { status: 'accordee', price: 21 } })])).ok).toBe(false)
  })
  it('bloque tant que la dérogation est seulement demandée', () => {
    expect(checkMinimumPrices.run(ctx([line({ unitPrice: 21, override: { status: 'demandee', price: 21 } })])).ok).toBe(false)
  })
})

describe('validateOrder : la liste de contrôles', () => {
  it('réussit quand tous les contrôles réussissent', () => {
    expect(validateOrder(ctx([line()]))).toEqual({ ok: true, blockers: [] })
  })
  it('remonte tous les blocages d’un coup (horaires et prix)', () => {
    const v = validateOrder(ctx([line({ unitPrice: 21 })], { startTime: null, endTime: null }))
    expect(v.ok).toBe(false)
    expect(v.blockers.map((b) => b.check)).toEqual(['horaires', 'prix_minimum'])
  })
  it('accepte un nouveau contrôle sans réécriture (ex. la faisabilité de US4A)', () => {
    const feasibility: OrderCheck = { id: 'faisabilite', us: 'US4A', run: () => ({ ok: false, reason: 'Personnel indisponible.' }) }
    const v = validateOrder(ctx([line()]), [checkHoursFilled, checkMinimumPrices, feasibility])
    expect(v.blockers).toEqual([{ check: 'faisabilite', reason: 'Personnel indisponible.', details: [] }])
  })
})
