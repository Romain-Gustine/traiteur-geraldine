import { describe, expect, it } from 'vitest'
import { canWriteReport, checkReportFields, checkReportSendable } from './reports'

const base = { role: 'maitre_hotel', assignedAsMaitreHotel: true, eventStatus: 'en_cours', reportStatus: null } as const

describe('US2 : qui rédige et quand', () => {
  it('le maître d’hôtel affecté rédige quand l’événement est En cours ou Clôturé', () => {
    expect(canWriteReport(base)).toEqual({ ok: true })
    expect(canWriteReport({ ...base, eventStatus: 'cloture' })).toEqual({ ok: true })
    expect(canWriteReport({ ...base, reportStatus: 'brouillon' })).toEqual({ ok: true })
  })
  it('pas avant le démarrage (Commandé, Devis…)', () => {
    for (const s of ['demande', 'devis', 'commande']) expect(canWriteReport({ ...base, eventStatus: s })).toMatchObject({ ok: false })
  })
  it('ni un maître d’hôtel non affecté, ni un autre rôle', () => {
    expect(canWriteReport({ ...base, assignedAsMaitreHotel: false })).toMatchObject({ ok: false })
    expect(canWriteReport({ ...base, role: 'commercial' })).toMatchObject({ ok: false })
    expect(canWriteReport({ ...base, role: 'admin_ceo' })).toMatchObject({ ok: false })
  })
  it('un rapport envoyé ne se modifie plus', () => {
    expect(canWriteReport({ ...base, reportStatus: 'envoye' })).toMatchObject({ ok: false, reason: expect.stringContaining('déjà été envoyé') })
  })
})

describe('US2 : envoi et contenu', () => {
  it('l’envoi exige au moins le déroulement', () => {
    expect(checkReportSendable({ course: '  ', incidents: 'Un verre cassé' })).toMatchObject({ ok: false })
    expect(checkReportSendable({ course: 'Tout s’est bien passé.' })).toEqual({ ok: true })
  })
  it('limite la taille de chaque champ', () => {
    expect(checkReportFields({ course: 'x'.repeat(4001) })).toMatchObject({ ok: false })
    expect(checkReportFields({ course: 12 })).toMatchObject({ ok: false })
    expect(checkReportFields({ course: 'ok', gaps: null })).toEqual({ ok: true })
  })
})
