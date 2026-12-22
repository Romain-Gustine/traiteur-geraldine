// US3 : encoder une absence. Demande par l'employé, validation par les RH, encodage pour le compte d'un employé, flexi-jobs.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { supplyFor } from './feasibility.ts'
import { ALL_ROLES, createOrderedEvent, startTestApi, type TestApi } from './testkit.ts'

let t: TestApi
let rh: string
let admin: string
let luc: string
beforeAll(async () => {
  t = await startTestApi()
  rh = await t.loginAs(t.emailOf('rh_logistique'))
  admin = await t.loginAs(t.emailOf('admin_ceo'))
  luc = await t.loginAs(t.emailOf('employe_terrain', 'chauffeur'))
})
afterAll(() => t.close())

const userId = (email: string) => (t.db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string }).id
const ask = (cookie: string, body: Record<string, unknown>) => t.call('POST', '/api/absences', { type: 'conge', ...body }, cookie)

describe('US3 : demande d’absence par l’employé', () => {
  it('crée une demande (début, fin, type, commentaire) au statut « demandée », visible dans « mes demandes »', async () => {
    const r = await ask(luc, { startDate: '2028-03-01', endDate: '2028-03-05', type: 'indisponibilite', comment: 'Déménagement' })
    expect(r.status).toBe(201)
    expect(r.body).toMatchObject({ status: 'demandee', type: 'indisponibilite', comment: 'Déménagement', onBehalf: false })
    const mine = (await t.call('GET', '/api/absences/mine', undefined, luc)).body as any[]
    expect(mine.some((a) => a.id === r.body.id)).toBe(true)
    // les autres employés ne voient pas cette demande
    const other = await t.loginAs(t.emailOf('employe_terrain', 'cuisinier'))
    expect(((await t.call('GET', '/api/absences/mine', undefined, other)).body as any[]).some((a) => a.id === r.body.id)).toBe(false)
  })

  it('refuse des dates incohérentes ou un type interdit (422) et un doublon de période (409)', async () => {
    expect((await ask(luc, { startDate: '2028-04-05', endDate: '2028-04-01' })).status).toBe(422)
    expect((await ask(luc, { startDate: '', endDate: '' })).status).toBe(422)
    expect((await ask(luc, { startDate: '2028-04-01', endDate: '2028-04-02', type: 'disponibilite' })).status).toBe(422) // réservé aux flexi-jobs
    expect((await ask(luc, { startDate: '2028-05-01', endDate: '2028-05-05' })).status).toBe(201)
    expect((await ask(luc, { startDate: '2028-05-03', endDate: '2028-05-08' })).status).toBe(409)
  })

  it('une demande en attente ne bloque RIEN : seule l’absence validée compte pour la faisabilité', async () => {
    const before = supplyFor(t.db, '2028-06-10').staff.chauffeur
    const r = await ask(luc, { startDate: '2028-06-10', endDate: '2028-06-10' })
    expect(supplyFor(t.db, '2028-06-10').staff.chauffeur).toBe(before)
    await t.call('POST', `/api/absences/${r.body.id}/validate`, {}, rh)
    expect(supplyFor(t.db, '2028-06-10').staff.chauffeur).toBe(before - 1)
  })

  it('on annule sa demande tant qu’elle n’est pas validée ; pas celle d’un autre', async () => {
    const r = await ask(luc, { startDate: '2028-07-01', endDate: '2028-07-02' })
    const other = await t.loginAs(t.emailOf('employe_terrain', 'serveur'))
    expect((await t.call('POST', `/api/absences/${r.body.id}/cancel`, {}, other)).status).toBe(404)
    expect((await t.call('POST', `/api/absences/${r.body.id}/cancel`, {}, luc)).status).toBe(200)
    expect((await t.call('GET', '/api/absences/mine', undefined, luc)).body.find((a: any) => a.id === r.body.id).status).toBe('annulee')
    const v = await ask(luc, { startDate: '2028-08-01', endDate: '2028-08-02' })
    await t.call('POST', `/api/absences/${v.body.id}/validate`, {}, rh)
    expect((await t.call('POST', `/api/absences/${v.body.id}/cancel`, {}, luc)).status).toBe(409)
  })

  it.each(ALL_ROLES)('%s %s : chaque employé peut encoder sa propre absence', async (role, sub) => {
    const cookie = await t.loginAs(t.emailOf(role, sub))
    const day = `2029-0${1 + ALL_ROLES.findIndex(([r2]) => r2 === role)}-15`
    expect((await ask(cookie, { startDate: day, endDate: day })).status).toBe(201)
  })
})

describe('US3 : validation par les RH', () => {
  it('les RH voient les demandes en attente, valident ou refusent (motif obligatoire) ; l’employé est notifié', async () => {
    const a = await ask(luc, { startDate: '2028-09-01', endDate: '2028-09-03' })
    const b = await ask(luc, { startDate: '2028-10-01', endDate: '2028-10-03' })
    const pending = (await t.call('GET', '/api/absences', undefined, rh)).body as any[]
    expect(pending.filter((x) => x.status !== 'demandee')).toEqual([])
    expect(pending.map((x) => x.id)).toEqual(expect.arrayContaining([a.body.id, b.body.id]))
    expect(pending.find((x) => x.id === a.body.id)).toMatchObject({ name: 'Luc Janssens', fieldSubtype: 'chauffeur' })

    expect((await t.call('POST', `/api/absences/${a.body.id}/validate`, {}, rh)).status).toBe(200)
    expect((await t.call('POST', `/api/absences/${b.body.id}/refuse`, { reason: ' ' }, rh)).status).toBe(422)
    expect((await t.call('POST', `/api/absences/${b.body.id}/refuse`, { reason: 'Période de forte activité' }, admin)).status).toBe(200)
    const mine = (await t.call('GET', '/api/absences/mine', undefined, luc)).body as any[]
    expect(mine.find((x) => x.id === a.body.id).status).toBe('validee')
    expect(mine.find((x) => x.id === b.body.id)).toMatchObject({ status: 'refusee', decisionReason: 'Période de forte activité' })
    const notifs = (await t.call('GET', '/api/notifications', undefined, luc)).body.items as any[]
    expect(notifs.some((n) => n.title === 'Absence validée')).toBe(true)
    expect(notifs.find((n) => n.title === 'Absence refusée').lines.join(' ')).toContain('Période de forte activité')
    expect((await t.call('POST', `/api/absences/${a.body.id}/validate`, {}, rh)).status).toBe(409) // déjà traitée
  })

  it('une absence refusée ne bloque rien ; une absence validée bloque l’affectation (US7)', async () => {
    const ev = await createOrderedEvent(t, '2028-11-06', { guests: 20 })
    const serveur = userId('serveur4@demo.example.com')
    const cookie = await t.loginAs('serveur4@demo.example.com')
    const abs = await ask(cookie, { startDate: '2028-11-06', endDate: '2028-11-06' })
    await t.call('POST', `/api/absences/${abs.body.id}/refuse`, { reason: 'Besoin de vous ce jour-là' }, rh)
    const okAssign = await t.call('POST', `/api/assignments/events/${ev}`, { userId: serveur }, rh)
    expect(okAssign.status).toBe(201)
    await t.call('DELETE', `/api/assignments/${okAssign.body.id}`, undefined, rh)
    const abs2 = await ask(cookie, { startDate: '2028-11-06', endDate: '2028-11-07' })
    await t.call('POST', `/api/absences/${abs2.body.id}/validate`, {}, rh)
    const blocked = await t.call('POST', `/api/assignments/events/${ev}`, { userId: serveur }, rh)
    expect(blocked.status).toBe(409)
    expect(blocked.body.conflicts[0].kind).toBe('absence')
  })

  it('6.2 : valider un congé retire la personne de ses événements et prévient les RH', async () => {
    const ev = await createOrderedEvent(t, '2028-12-04', { guests: 20 })
    const email = 'serveur5@demo.example.com'
    await t.call('POST', `/api/assignments/events/${ev}`, { userId: userId(email) }, rh)
    const abs = await ask(await t.loginAs(email), { startDate: '2028-12-04', endDate: '2028-12-04' })
    const r = await t.call('POST', `/api/absences/${abs.body.id}/validate`, {}, rh)
    expect(r.body.warnings).toHaveLength(1)
    expect(r.body.warnings[0]).toContain('retiré')
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM assignments WHERE event_id = ? AND user_id = ?').get(ev, userId(email))).toEqual({ n: 0 })
  })

  it('les RH encodent une absence POUR LE COMPTE d’un employé : validée tout de suite ; le commercial ne le peut pas', async () => {
    const hugo = userId(t.emailOf('employe_terrain', 'serveur'))
    const r = await t.call('POST', '/api/absences', { userId: hugo, type: 'conge', startDate: '2028-12-20', endDate: '2028-12-24' }, rh)
    expect(r.status).toBe(201)
    expect(r.body).toMatchObject({ status: 'validee', onBehalf: true, name: 'Hugo Claes' })
    const hugoCookie = await t.loginAs(t.emailOf('employe_terrain', 'serveur'))
    expect(((await t.call('GET', '/api/absences/mine', undefined, hugoCookie)).body as any[]).some((a) => a.id === r.body.id)).toBe(true)
    const commercial = await t.loginAs(t.emailOf('commercial'))
    expect((await t.call('POST', '/api/absences', { userId: hugo, type: 'conge', startDate: '2029-01-02', endDate: '2029-01-03' }, commercial)).status).toBe(403)
    expect((await t.call('POST', '/api/absences', { userId: hugo, type: 'conge', startDate: '2029-01-02', endDate: '2029-01-03' }, hugoCookie)).status).toBe(201) // pour lui-même seulement : userId ignoré s'il s'agit de soi
  })
})

describe('US3 : flexi-jobs', () => {
  it('un flexi-job déclare ses disponibilités avec le même mécanisme ; elles comptent une fois validées', async () => {
    const flexi = await t.loginAs(t.emailOf('employe_terrain', 'flexi_job'))
    const before = supplyFor(t.db, '2029-02-10').flexi
    const r = await ask(flexi, { type: 'disponibilite', startDate: '2029-02-09', endDate: '2029-02-12' })
    expect(r.status).toBe(201)
    expect(supplyFor(t.db, '2029-02-10').flexi).toBe(before) // pas encore validée
    await t.call('POST', `/api/absences/${r.body.id}/validate`, {}, rh)
    expect(supplyFor(t.db, '2029-02-10').flexi).toBe(before + 1)
    expect((await ask(flexi, { type: 'conge', startDate: '2029-03-01', endDate: '2029-03-02' })).status).toBe(422) // un flexi ne pose pas de congé
  })
})

describe('US3 : droits d’accès et absence de données commerciales', () => {
  it.each(ALL_ROLES.filter(([role]) => role !== 'rh_logistique' && role !== 'admin_ceo'))('%s : 403 sur la vue RH', async (role, sub) => {
    const cookie = await t.loginAs(t.emailOf(role, sub))
    for (const [method, path, body] of [
      ['GET', '/api/absences', undefined],
      ['GET', '/api/absences/employees', undefined],
      ['POST', '/api/absences/x/validate', {}],
      ['POST', '/api/absences/x/refuse', { reason: 'non' }],
    ] as const) expect((await t.call(method, path, body, cookie)).status, `${method} ${path}`).toBe(403)
  })
  it('aucune donnée commerciale ni financière dans les réponses', async () => {
    for (const [cookie, path] of [[luc, '/api/absences/mine'], [rh, '/api/absences?status=toutes'], [rh, '/api/absences/employees']] as const) {
      const r = await t.call('GET', path, undefined, cookie)
      expect(r.raw, path).not.toMatch(/price|prix|€|EV-\d{4}|client|devis|total/i)
    }
  })
  it('sans connexion : 401', async () => {
    expect((await t.call('GET', '/api/absences/mine')).status).toBe(401)
  })
})
