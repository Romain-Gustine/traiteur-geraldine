import { describe, expect, it } from 'vitest'
import { daysBeforeEvent, describeFieldChanges, describeLineChange, describeItemChange, describeNeedChanges, explainMode, isSmallChange, modificationMode, needsCeoAlert, NO_CHANGE, sizeOf, textsFor } from './modification'
import { DEFAULT_SETTINGS } from './settings'

describe('US6 : date limite et qui applique', () => {
  it('compte les jours avant l’événement', () => {
    expect(daysBeforeEvent('2026-11-14', '2026-11-07')).toBe(7)
    expect(daysBeforeEvent('2026-11-14', '2026-11-14')).toBe(0)
  })
  it('le commercial applique directement jusqu’à J-7 inclus, puis ses modifications deviennent des demandes', () => {
    expect(modificationMode('commercial', 7, 7)).toBe('direct')
    expect(modificationMode('commercial', 6, 7)).toBe('demande')
    expect(modificationMode('commercial', 0, 7)).toBe('demande')
  })
  it('l’administrateur applique toujours directement ; les autres rôles ne modifient pas', () => {
    expect(modificationMode('admin_ceo', 1, 7)).toBe('direct')
    expect(modificationMode('rh_logistique', 30, 7)).toBe('refuse')
    expect(modificationMode('responsable_cuisine', 30, 7)).toBe('refuse')
  })
  it('la date limite est un paramètre', () => {
    expect(modificationMode('commercial', 10, 14)).toBe('demande')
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

describe('6.4 : petites modifications, seuils et délégation', () => {
  const s = { ...DEFAULT_SETTINGS }
  it('une petite modification s’applique même hors délai ; une grande demande un accord', () => {
    expect(modificationMode('commercial', 1, s, { ...NO_CHANGE, guestDelta: 5 })).toBe('direct')
    expect(modificationMode('commercial', 1, s, { ...NO_CHANGE, guestDelta: 6 })).toBe('demande')
    expect(modificationMode('commercial', 1, s, { ...NO_CHANGE, materialDelta: 15 })).toBe('direct')
    expect(modificationMode('commercial', 1, s, { ...NO_CHANGE, materialDelta: 16 })).toBe('demande')
    expect(modificationMode('commercial', 1, s, { ...NO_CHANGE, heavy: true })).toBe('demande')
  })
  it('changer un téléphone ne relance rien', () => {
    expect(isSmallChange(sizeOf({ guestCount: 50 }, { fields: { onsiteContact: 'Nouveau — 0470 55 55 55' } }))).toBe(true)
    const c = describeFieldChanges({ guestCount: 50, startTime: null, endTime: null, location: null, onsiteContact: 'Ancien' }, { onsiteContact: 'Nouveau' })
    expect(textsFor(c, 'rh', 'cuisine', 'logistique')).toEqual([])
    expect(textsFor(c, 'terrain')).toEqual(['Contact sur place : Ancien → Nouveau'])
  })
  it('un prix sous le minimum reste une décision du CEO, même si le commercial a la délégation', () => {
    const delegated = { ...s, change_approver_role: 'commercial' as const }
    expect(modificationMode('commercial', 1, delegated, { ...NO_CHANGE, heavy: true })).toBe('direct')
    expect(modificationMode('commercial', 30, delegated, { ...NO_CHANGE, priceIssue: true })).toBe('demande')
  })
  it('au-dessus du seuil de matériel, le CEO est alerté', () => {
    expect(needsCeoAlert({ ...NO_CHANGE, materialDelta: 15 })).toBe(false)
    expect(needsCeoAlert({ ...NO_CHANGE, materialDelta: 16 })).toBe(true)
  })
  it('messages explicites', () => {
    expect(describeItemChange('Chaises', 50, 60)!.text).toBe('10 chaises en plus : charger 60 et non 50')
    expect(describeItemChange('Chaises', 60, 50)!.text).toBe('10 chaises en moins : charger 50 et non 60')
    expect(describeItemChange('Chaises', 60, 60)).toBeNull()
    expect(explainMode('demande', 'commercial', 2, s)).toContain('demande d’accord')
  })
  it('les RH ne sont prévenues que si le nombre de personnes nécessaires change', () => {
    const n = { serveur: 2, cuisinier: 2, chauffeur: 1, vehicule: 1 }
    expect(describeNeedChanges(n, n)).toEqual([])
    const c = describeNeedChanges(n, { ...n, serveur: 3 })
    expect(textsFor(c, 'rh')).toEqual(['Besoin en serveurs : 2 → 3'])
    expect(textsFor(c, 'logistique')).toEqual([])
  })
})
