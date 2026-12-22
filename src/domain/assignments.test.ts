import { describe, expect, it } from 'vitest'
import { coverageOf, coverageText, eligibleRoles, findConflicts, isFullyCovered, missingText } from './assignments'
import { eventInterval } from './dates'

const slot = eventInterval('2026-11-14', '19:00', '01:00')

describe('US7 : éligibilité', () => {
  it('chaque type de terrain ne remplit que son poste ; le flexi-job sert, conduit, ou dirige s’il y est habitué ; jamais un cuisinier (6.1, 6.2)', () => {
    expect(eligibleRoles({ role: 'employe_terrain', fieldSubtype: 'serveur' })).toEqual(['serveur'])
    expect(eligibleRoles({ role: 'employe_terrain', fieldSubtype: 'flexi_job' })).toEqual(['serveur', 'chauffeur'])
    expect(eligibleRoles({ role: 'employe_terrain', fieldSubtype: 'flexi_job', canLead: true })).toEqual(['serveur', 'chauffeur', 'maitre_hotel'])
    expect(eligibleRoles({ role: 'employe_terrain', fieldSubtype: 'cuisinier' })).toEqual([])
    expect(eligibleRoles({ role: 'maitre_hotel', fieldSubtype: null })).toEqual(['maitre_hotel'])
    expect(eligibleRoles({ role: 'commercial', fieldSubtype: null })).toEqual([])
  })
})

describe('US7 : conflits', () => {
  it('aucun conflit sans chevauchement', () => {
    const other = { reference: 'EV-1', label: 'Mariage', slot: eventInterval('2026-11-14', '08:00', '12:00') }
    expect(findConflicts({ slot, others: [other] })).toEqual([])
  })
  it('chevauchement : personne déjà affectée (créneaux passant minuit compris)', () => {
    const other = { reference: 'EV-2', label: 'Buffet', slot: eventInterval('2026-11-14', '23:00', '03:00') } // commence avant la fin du créneau (01:00) et passe minuit
    expect(findConflicts({ slot, others: [other] })[0]).toMatchObject({ kind: 'deja_affecte' })
  })
  it('absence validée couvrant la date', () => {
    const c = findConflicts({ slot, others: [], absences: [{ startDate: '2026-11-13', endDate: '2026-11-15', type: 'conge' }] })
    expect(c).toEqual([{ kind: 'absence', message: 'Absent (congé validé du 13/11 au 15/11)' }])
  })
  it('absence qui se termine la veille : pas de conflit', () => {
    expect(findConflicts({ slot, others: [], absences: [{ startDate: '2026-11-10', endDate: '2026-11-13', type: 'conge' }] })).toEqual([])
  })
  it('flexi-job sans disponibilité validée : conflit signalé', () => {
    expect(findConflicts({ slot, others: [], requiresAvailability: true, availabilities: [] })[0]).toMatchObject({ kind: 'non_disponible' })
    expect(findConflicts({ slot, others: [], requiresAvailability: true, availabilities: [{ startDate: '2026-11-14', endDate: '2026-11-14', type: 'disponibilite' }] })).toEqual([])
  })
})

describe('US7 : couverture du besoin', () => {
  const needs = { serveur: 5, chauffeur: 1, vehicule: 1 }
  it('compte par poste et par véhicule', () => {
    const lines = coverageOf(needs, [
      { role: 'serveur', vehicle: false }, { role: 'serveur', vehicle: false }, { role: 'serveur', vehicle: false },
      { role: null, vehicle: true }, { role: 'maitre_hotel', vehicle: false },
    ])
    expect(lines.map(coverageText)).toEqual(['Serveurs : 3 / 5', 'Chauffeurs : 0 / 1', 'Véhicules : 1 / 1'])
    expect(isFullyCovered(lines)).toBe(false)
  })
  it('complet quand tout est couvert', () => {
    expect(isFullyCovered(coverageOf({ serveur: 1, chauffeur: 0, vehicule: 0 }, [{ role: 'serveur', vehicle: false }]))).toBe(true)
  })
})

describe('V2 : ce qui manque, en toutes lettres', () => {
  it('ne cite que les postes incomplets, avec le bon pluriel', () => {
    const lines = coverageOf({ serveur: 3, chauffeur: 1, vehicule: 0 }, [{ role: 'serveur', vehicle: false }])
    expect(missingText(lines)).toBe('2 serveurs, 1 chauffeur')
    expect(missingText([])).toBe('')
  })
})
