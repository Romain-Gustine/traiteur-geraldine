import { describe, expect, it } from 'vitest'
import { allowedTypes, canCancel, canDecide, checkAbsenceInput, periodsOverlap } from './absences'

const ok = { startDate: '2026-12-01', endDate: '2026-12-05', type: 'conge' }

describe('US3 : saisie d’une absence', () => {
  it('accepte une période valide, y compris d’un seul jour', () => {
    expect(checkAbsenceInput(ok, false)).toEqual({ ok: true })
    expect(checkAbsenceInput({ ...ok, endDate: '2026-12-01' }, false)).toEqual({ ok: true })
  })
  it('refuse une fin avant le début, des dates manquantes ou mal formées', () => {
    expect(checkAbsenceInput({ ...ok, endDate: '2026-11-30' }, false)).toMatchObject({ ok: false, reason: expect.stringContaining('avant') })
    expect(checkAbsenceInput({ ...ok, startDate: '' }, false)).toMatchObject({ ok: false })
    expect(checkAbsenceInput({ ...ok, startDate: '01/12/2026' }, false)).toMatchObject({ ok: false })
  })
  it('refuse une période de plus d’un an', () => {
    expect(checkAbsenceInput({ ...ok, endDate: '2028-01-01' }, false)).toMatchObject({ ok: false })
  })
  it('types : congé / indisponibilité / autre pour tous ; disponibilité pour les flexi-jobs seulement', () => {
    expect(allowedTypes(false)).toEqual(['conge', 'indisponibilite', 'autre'])
    expect(allowedTypes(true)).toContain('disponibilite')
    expect(checkAbsenceInput({ ...ok, type: 'disponibilite' }, false)).toMatchObject({ ok: false })
    expect(checkAbsenceInput({ ...ok, type: 'disponibilite' }, true)).toEqual({ ok: true })
    expect(checkAbsenceInput({ ...ok, type: 'conge' }, true)).toMatchObject({ ok: false })
  })
})

describe('US3 : annulation, décision, chevauchement', () => {
  it('on annule tant que la demande n’est pas validée', () => {
    expect(canCancel('demandee')).toBe(true)
    expect(canCancel('validee')).toBe(false)
    expect(canCancel('refusee')).toBe(false)
  })
  it('seule une demande en attente se décide', () => {
    expect(canDecide('demandee')).toBe(true)
    expect(canDecide('validee')).toBe(false)
  })
  it('détecte le chevauchement de périodes (bornes incluses)', () => {
    expect(periodsOverlap({ startDate: '2026-12-01', endDate: '2026-12-05' }, { startDate: '2026-12-05', endDate: '2026-12-08' })).toBe(true)
    expect(periodsOverlap({ startDate: '2026-12-01', endDate: '2026-12-05' }, { startDate: '2026-12-06', endDate: '2026-12-08' })).toBe(false)
  })
})
