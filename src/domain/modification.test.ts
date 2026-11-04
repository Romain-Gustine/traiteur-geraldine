import { describe, expect, it } from 'vitest'
import { daysBeforeEvent, describeFieldChanges, describeLineChange, modificationMode, splitForRecipients } from './modification'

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
  it('horaire et lieu concernent aussi le terrain ; le nombre de personnes seulement cuisine et RH', () => {
    const c = describeFieldChanges(before, { guestCount: 160, startTime: '18:00' })
    expect(splitForRecipients(c)).toEqual({ forOffice: ['Nombre de personnes : 150 → 160', 'Heure de début : 19:00 → 18:00'], forAssigned: ['Heure de début : 19:00 → 18:00'] })
  })
  it('un changement de prix n’apparaît jamais dans le texte destiné aux notifications', () => {
    const d = describeLineChange({ label: 'Buffet', quantity: 10, unitPrice: 24 }, { label: 'Buffet', quantity: 12, unitPrice: 22 })!
    expect(d.text).toBe('Buffet : quantité 10 → 12')
    expect(d.financialText).toMatch(/prix 24,00\s€ → 22,00\s€/)
    const priceOnly = describeLineChange({ label: 'Buffet', quantity: 10, unitPrice: 24 }, { label: 'Buffet', quantity: 10, unitPrice: 22 })!
    expect(priceOnly.text).toBe('')
    expect(splitForRecipients([priceOnly]).forOffice).toEqual([])
  })
  it('ajout et retrait de ligne', () => {
    expect(describeLineChange(null, { label: 'Boissons', quantity: 30, unitPrice: 3.5 })!.text).toBe('Ajout : Boissons × 30')
    expect(describeLineChange({ label: 'Boissons', quantity: 30, unitPrice: 3.5 }, null)!.text).toBe('Retrait : Boissons')
    expect(describeLineChange({ label: 'X', quantity: 1, unitPrice: 1 }, { label: 'X', quantity: 1, unitPrice: 1 })).toBeNull()
  })
})
