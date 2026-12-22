// US5 : mon planning. Uniquement mes affectations, aucune donnée financière, accès réservé au terrain et au maître d'hôtel.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addDays } from '../src/domain/dates.ts'
import { todayIso } from '../src/domain/format.ts'
import { ALL_ROLES, startTestApi, type TestApi } from './testkit.ts'

let t: TestApi
beforeAll(async () => { t = await startTestApi() })
afterAll(() => t.close())

const FIELD = [['employe_terrain', 'chauffeur'], ['employe_terrain', 'serveur'], ['employe_terrain', 'flexi_job'], ['maitre_hotel', undefined]] as const

describe('US5 : contenu du planning', () => {
  it('le chauffeur voit son événement du jour avec adresse, horaire, rôle et véhicules', async () => {
    const cookie = await t.loginAs(t.emailOf('employe_terrain', 'chauffeur'))
    const r = await t.call('GET', '/api/planning', undefined, cookie)
    expect(r.status).toBe(200)
    expect(r.body.range).toBe('today')
    expect(r.body.items).toHaveLength(3) // V2 : tournée de trois livraisons, dans l'ordre horaire
    expect(r.body.items[1]).toMatchObject({ title: expect.stringContaining('Fleurus'), role: 'chauffeur', startTime: '12:00', endTime: '14:30', eventDate: todayIso() })
    expect(r.body.items[1].location).toContain('Fleurus')
    expect(r.body.items[1].vehicles).toHaveLength(2)
  })

  it.each(FIELD)('%s %s : uniquement ses propres affectations, jamais celles des autres', async (role, sub) => {
    const email = t.emailOf(role, sub)
    const cookie = await t.loginAs(email)
    const mine = (t.db.prepare(`SELECT e.id FROM assignments a JOIN events e ON e.id = a.event_id JOIN users u ON u.id = a.user_id
      WHERE u.email = ? AND e.status IN ('commande','en_cours') AND e.event_date BETWEEN ? AND ?`).all(email, todayIso(), addDays(todayIso(), 60)) as { id: string }[]).map((x) => x.id).sort()
    const r = await t.call('GET', '/api/planning?range=upcoming', undefined, cookie)
    expect(r.status).toBe(200)
    expect(r.body.items.map((i: any) => i.eventId).sort()).toEqual(mine)
  })

  it('les onglets Demain et Cette semaine filtrent sur la bonne période', async () => {
    const cookie = await t.loginAs(t.emailOf('maitre_hotel'))
    const tomorrow = (await t.call('GET', '/api/planning?range=tomorrow', undefined, cookie)).body
    for (const i of tomorrow.items) expect(i.eventDate).toBe(addDays(todayIso(), 1))
    const week = (await t.call('GET', '/api/planning?range=week', undefined, cookie)).body
    for (const i of week.items) expect(i.eventDate >= week.from && i.eventDate <= week.to).toBe(true)
    expect((await t.call('GET', '/api/planning?range=bidon', undefined, cookie)).body.range).toBe('today')
  })

  it('6.1 : un cuisinier n’a aucun événement dans son planning (403)', async () => {
    const cuisinier = await t.loginAs(t.emailOf('employe_terrain', 'cuisinier'))
    for (const p of ['/api/planning', '/api/planning?range=upcoming', '/api/planning/tour']) expect((await t.call('GET', p, undefined, cuisinier)).status, p).toBe(403)
  })

  it('seuls les chauffeurs reçoivent les véhicules', async () => {
    const serveur = await t.loginAs(t.emailOf('employe_terrain', 'serveur'))
    const r = (await t.call('GET', '/api/planning', undefined, serveur)).body
    for (const i of r.items) expect(i.vehicles).toEqual([])
  })
})

describe('US5 : aucune donnée financière', () => {
  it.each(FIELD)('%s %s : aucune clé ni valeur de prix, de montant ou de marge', async (role, sub) => {
    const cookie = await t.loginAs(t.emailOf(role, sub))
    for (const range of ['today', 'tomorrow', 'week', 'upcoming']) {
      const r = await t.call('GET', `/api/planning?range=${range}`, undefined, cookie)
      expect(r.raw, range).not.toMatch(/price|Price|prix|montant|marge|€|total|vat|tva/i)
    }
  })
})

describe('US5 : droits d’accès', () => {
  it.each(ALL_ROLES.filter(([role]) => role !== 'employe_terrain' && role !== 'maitre_hotel'))('%s : 403', async (role, sub) => {
    const cookie = await t.loginAs(t.emailOf(role, sub))
    expect((await t.call('GET', '/api/planning', undefined, cookie)).status).toBe(403)
  })
  it('sans connexion : 401', async () => {
    expect((await t.call('GET', '/api/planning')).status).toBe(401)
  })
})
