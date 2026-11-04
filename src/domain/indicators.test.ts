import { describe, expect, it } from 'vitest'
import { coverageOf } from './assignments'
import { incompleteLevel, staffIndicator, stockIndicator, vehicleIndicator, weekKpis } from './indicators'

const needs = { serveur: 5, cuisinier: 2, chauffeur: 1, vehicule: 1 }
const full = coverageOf(needs, [
  ...Array(5).fill({ role: 'serveur', vehicle: false }), ...Array(2).fill({ role: 'cuisinier', vehicle: false }), { role: 'chauffeur', vehicle: false }, { role: null, vehicle: true },
])
const partial = coverageOf(needs, [{ role: 'serveur', vehicle: false }, { role: 'serveur', vehicle: false }, { role: 'cuisinier', vehicle: false }])

describe('US10 : seuils personnel et véhicules', () => {
  it('vert quand le besoin est couvert, quel que soit le délai', () => {
    for (const d of [10, 3, 0]) expect(staffIndicator(full, d).level).toBe('vert')
    expect(vehicleIndicator(full, 0).level).toBe('vert')
  })
  it('« À compléter » (neutre) si incomplet à plus de J-3', () => {
    expect(incompleteLevel(4)).toBe('a_completer')
    expect(incompleteLevel(30)).toBe('a_completer')
  })
  it('orange si incomplet entre J-3 et J-2', () => {
    expect(incompleteLevel(3)).toBe('orange')
    expect(incompleteLevel(2)).toBe('orange')
  })
  it('rouge si incomplet à J-1 ou le jour J', () => {
    expect(incompleteLevel(1)).toBe('rouge')
    expect(incompleteLevel(0)).toBe('rouge')
    expect(incompleteLevel(-1)).toBe('rouge')
  })
  it('la raison dit ce qui manque, en clair', () => {
    const s = staffIndicator(partial, 2)
    expect(s.level).toBe('orange')
    expect(s.reason).toBe('Incomplet à J-2 — Serveurs : 2 / 5, Cuisiniers : 1 / 2, Chauffeurs : 0 / 1')
    expect(vehicleIndicator(partial, 0)).toMatchObject({ level: 'rouge', reason: 'Incomplet le jour J — Véhicules : 0 / 1' })
  })
  it('les véhicules ne comptent pas dans le personnel, ni l’inverse', () => {
    const onlyVehicleMissing = coverageOf(needs, [...Array(5).fill({ role: 'serveur', vehicle: false }), ...Array(2).fill({ role: 'cuisinier', vehicle: false }), { role: 'chauffeur', vehicle: false }])
    expect(staffIndicator(onlyVehicleMissing, 1).level).toBe('vert')
    expect(vehicleIndicator(onlyVehicleMissing, 1).level).toBe('rouge')
  })
})

describe('US10 : stock', () => {
  it('vert sans manque, rouge sinon, avec la raison', () => {
    expect(stockIndicator([]).level).toBe('vert')
    const s = stockIndicator(['Stock insuffisant pour « Chaises » le 14/11 : 100 en stock, 120 requis'])
    expect(s.level).toBe('rouge')
    expect(s.reason).toContain('Chaises')
  })
})

describe('US10 : indicateurs en tête', () => {
  it('compte les événements, les couverts et le pourcentage entièrement staffé', () => {
    const k = weekKpis([
      { status: 'commande', guestCount: 100, staffed: true }, { status: 'commande', guestCount: 50, staffed: false },
      { status: 'en_cours', guestCount: 25, staffed: true }, { status: 'devis', guestCount: 30, staffed: false },
    ])
    expect(k).toEqual({ events: 4, guests: 205, staffedPct: 67 })
  })
  it('pas de pourcentage sans événement commandé', () => {
    expect(weekKpis([{ status: 'devis', guestCount: 10, staffed: false }]).staffedPct).toBeNull()
  })
})
