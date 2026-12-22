import { describe, expect, it } from 'vitest'
import { DEFAULT_DEADLINE_HOURS, describeFieldChanges, describeItemChange, describeLineChange, describeNeedChanges, explainMode, hoursBeforeEvent, modificationMode, textsFor } from './modification'

describe('US6 : date limite et qui applique', () => {
  it('compte les heures avant l’événement, à la minute près', () => {
    expect(hoursBeforeEvent('2026-11-14', '12:00', '2026-11-13T12:00')).toBe(24)
    expect(hoursBeforeEvent('2026-11-14', '12:00', '2026-11-13T12:01')).toBe(23)
    expect(hoursBeforeEvent('2026-11-14', '12:00', '2026-11-14T13:00')).toBe(-1)
  })
  it('6.3 : le commercial applique jusqu’à 24 h avant, puis ses modifications deviennent des demandes (jamais un refus)', () => {
    expect(DEFAULT_DEADLINE_HOURS).toBe(24)
    expect(modificationMode('commercial', 24)).toBe('direct')
    expect(modificationMode('commercial', 23)).toBe('demande')
    expect(modificationMode('commercial', -2)).toBe('demande')
  })
  it('l’administrateur applique toujours directement ; les autres rôles ne modifient pas', () => {
    expect(modificationMode('admin_ceo', 1)).toBe('direct')
    for (const r of ['rh_logistique', 'responsable_cuisine', 'responsable_evenementiel']) expect(modificationMode(r, 300)).toBe('refuse')
  })
  it('le délai est réglable ; un prix sous le minimum demande toujours l’accord du CEO', () => {
    expect(modificationMode('commercial', 40, 48)).toBe('demande')
    expect(modificationMode('commercial', 300, 24, true)).toBe('demande')
    expect(modificationMode('admin_ceo', 300, 24, true)).toBe('direct')
  })
  it('l’écran explique ce qui va se passer', () => {
    expect(explainMode('demande', 20, 24)).toContain('demande d’accord au CEO')
    expect(explainMode('direct', 72, 24)).toBe('L’événement a lieu dans 3 jours : la modification s’applique tout de suite.')
  })
})

describe('US6 : description des changements (ancienne et nouvelle valeur)', () => {
  const before = { guestCount: 150, startTime: '19:00:00', endTime: '01:00', location: 'Château A' }
  it('liste uniquement les champs réellement modifiés', () => {
    const c = describeFieldChanges(before, { guestCount: 160, startTime: '19:00', location: 'Château B' })
    expect(c.map((x) => x.text)).toEqual(['Nombre de personnes : 150 → 160', 'Lieu : Château A → Château B'])
  })
  it('chaque équipe ne lit que ce qui la concerne', () => {
    const c = describeFieldChanges(before, { guestCount: 160, startTime: '18:00' })
    expect(textsFor(c, 'cuisine')).toEqual(['Nombre de personnes : 150 → 160', 'Heure de début : 19:00 → 18:00'])
    expect(textsFor(c, 'terrain')).toEqual(['Heure de début : 19:00 → 18:00'])
    expect(textsFor(c, 'rh')).toEqual(['Heure de début : 19:00 → 18:00']) // le nombre de personnes : seulement si le besoin change
  })
  it('un changement de prix n’apparaît jamais dans le texte destiné aux notifications', () => {
    const d = describeLineChange({ label: 'Buffet', quantity: 10, unitPrice: 24 }, { label: 'Buffet', quantity: 12, unitPrice: 22 })!
    expect(d.text).toBe('Buffet : quantité 10 → 12')
    expect(d.financialText).toMatch(/prix 24,00\s€ → 22,00\s€/)
    const priceOnly = describeLineChange({ label: 'Buffet', quantity: 10, unitPrice: 24 }, { label: 'Buffet', quantity: 10, unitPrice: 22 })!
    expect(priceOnly.text).toBe('')
    expect(textsFor([priceOnly], 'cuisine', 'rh', 'logistique', 'terrain')).toEqual([])
  })
  it('ajout et retrait de ligne', () => {
    expect(describeLineChange(null, { label: 'Boissons', quantity: 30, unitPrice: 3.5 })!.text).toBe('Ajout : Boissons × 30')
    expect(describeLineChange({ label: 'Boissons', quantity: 30, unitPrice: 3.5 }, null)!.text).toBe('Retrait : Boissons')
    expect(describeLineChange({ label: 'X', quantity: 1, unitPrice: 1 }, { label: 'X', quantity: 1, unitPrice: 1 })).toBeNull()
  })
})

describe('Qui est prévenu', () => {
  it('changer un téléphone ne concerne que le terrain', () => {
    const c = describeFieldChanges({ guestCount: 50, startTime: null, endTime: null, location: null, onsiteContact: 'Ancien' }, { onsiteContact: 'Nouveau' })
    expect(textsFor(c, 'rh', 'cuisine', 'logistique')).toEqual([])
    expect(textsFor(c, 'terrain')).toEqual(['Contact sur place : Ancien → Nouveau'])
  })
  it('le matériel concerne la logistique seulement', () => {
    const c = describeItemChange('Chaises', 50, 60)!
    expect(c.text).toBe('Chaises : 50 → 60')
    expect(textsFor([c], 'cuisine', 'rh', 'terrain')).toEqual([])
    expect(describeItemChange('Chaises', 60, 60)).toBeNull()
  })
  it('les RH ne sont prévenues que si le nombre de personnes nécessaires change', () => {
    const n = { serveur: 2, chauffeur: 1, vehicule: 1 }
    expect(describeNeedChanges(n, n)).toEqual([])
    const c = describeNeedChanges(n, { ...n, serveur: 3 })
    expect(textsFor(c, 'rh')).toEqual(['Besoin en serveurs : 2 → 3'])
    expect(textsFor(c, 'logistique')).toEqual([])
  })
})
