// Changement de rôle en un clic : vraie session côté serveur, droits exactement ceux du rôle choisi.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { DEMO_ACCOUNTS } from '../src/features/auth/demoData.ts'
import { startTestApi, type TestApi } from './testkit.ts'

let t: TestApi
beforeAll(async () => { t = await startTestApi() })
afterAll(() => t.close())

const cookieOf = (setCookie: string | null) => setCookie!.split(';')[0]

describe('POST /api/session/switch', () => {
  it('chauffeur : /api/events répond 403 ; retour en admin : 200 (nouveau cookie à chaque changement)', async () => {
    const admin = await t.loginAs(t.emailOf('admin_ceo'))
    const accounts = await t.call('GET', '/api/session/accounts', undefined, admin)
    expect(accounts.status).toBe(200)
    expect(accounts.body).toHaveLength(DEMO_ACCOUNTS.length)
    const chauffeurId = accounts.body.find((a: { fieldSubtype: string }) => a.fieldSubtype === 'chauffeur').id
    const adminId = accounts.body.find((a: { role: string }) => a.role === 'admin_ceo').id

    const toDriver = await t.call('POST', '/api/session/switch', { userId: chauffeurId }, admin)
    expect(toDriver.status).toBe(200)
    expect(toDriver.body).toMatchObject({ role: 'employe_terrain', fieldSubtype: 'chauffeur' })
    const driver = cookieOf(toDriver.setCookie)
    expect(driver).not.toBe(admin)
    expect(toDriver.setCookie).toMatch(/HttpOnly/i)
    expect(toDriver.setCookie).toMatch(/SameSite=Lax/i)
    expect((await t.call('GET', '/api/events', undefined, driver)).status).toBe(403)
    expect((await t.call('GET', '/api/auth/me', undefined, driver)).body.role).toBe('employe_terrain')

    const back = await t.call('POST', '/api/session/switch', { userId: adminId }, driver)
    expect(back.status).toBe(200)
    expect((await t.call('GET', '/api/events', undefined, cookieOf(back.setCookie))).status).toBe(200)
  })

  it('l’ancienne session est supprimée côté serveur', async () => {
    const admin = await t.loginAs(t.emailOf('admin_ceo'))
    const id = (await t.call('GET', '/api/session/accounts', undefined, admin)).body[1].id
    await t.call('POST', '/api/session/switch', { userId: id }, admin)
    expect((await t.call('GET', '/api/auth/me', undefined, admin)).status).toBe(401)
  })

  it('refuse un compte inexistant (404) et une demande sans identifiant, sans toucher à la session', async () => {
    const admin = await t.loginAs(t.emailOf('admin_ceo'))
    for (const body of [{ userId: 'inconnu' }, {}, { userId: 42 }]) {
      const r = await t.call('POST', '/api/session/switch', body, admin)
      expect(r.status).toBe(404)
      expect(r.setCookie).toBeNull()
    }
    expect((await t.call('GET', '/api/auth/me', undefined, admin)).status).toBe(200)
  })

  it('exige une session : 401 sans connexion, pour la liste comme pour le changement', async () => {
    expect((await t.call('GET', '/api/session/accounts')).status).toBe(401)
    const id = (t.db.prepare('SELECT id FROM users LIMIT 1').get() as { id: string }).id
    expect((await t.call('POST', '/api/session/switch', { userId: id })).status).toBe(401)
  })
})
