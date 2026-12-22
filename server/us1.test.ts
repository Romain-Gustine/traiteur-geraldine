// US1 : fiche événement simplifiée (jamais de donnée financière), droits par rôle, démarrage et clôture.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { todayIso } from '../src/domain/format.ts'
import { addDays } from '../src/domain/dates.ts'
import { ALL_ROLES, createOrderedEvent, startTestApi, type TestApi } from './testkit.ts'

let t: TestApi
let rh: string
let admin: string
beforeAll(async () => {
  t = await startTestApi()
  rh = await t.loginAs(t.emailOf('rh_logistique'))
  admin = await t.loginAs(t.emailOf('admin_ceo'))
})
afterAll(() => t.close())

const userId = (email: string) => (t.db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string }).id
const FINANCIAL = /price|Price|prix|montant|marge|€|total|unit_price|tva|vat|amount/i
const eventWhere = (sql: string) => (t.db.prepare(`SELECT id FROM events WHERE ${sql} LIMIT 1`).get() as { id: string }).id

describe('US1 : contenu de la fiche', () => {
  it('affiche date, lieu, horaires, menu résumé, personnes, équipe, véhicules, remarques et contact sur place', async () => {
    const id = eventWhere("status = 'commande' AND notes IS NOT NULL AND onsite_contact IS NOT NULL AND id IN (SELECT event_id FROM assignments WHERE vehicle_id IS NOT NULL)")
    const r = await t.call('GET', `/api/sheets/${id}`, undefined, rh)
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ id, status: 'commande' })
    for (const key of ['eventDate', 'startTime', 'endTime', 'location', 'guestCount', 'notes', 'onsiteContact', 'title']) expect(r.body[key], key).toBeTruthy()
    expect(r.body.menu.length).toBeGreaterThan(0)
    expect(r.body.menu[0]).toEqual({ label: expect.any(String), quantity: expect.any(Number), unit: expect.any(String) })
    expect(r.body.staff.length).toBeGreaterThan(0)
    expect(r.body.vehicles.length).toBeGreaterThan(0)
  })

  it('la fiche d’un dossier encore en Devis ou Demande n’existe pas (404)', async () => {
    expect((await t.call('GET', `/api/sheets/${eventWhere("status = 'devis'")}`, undefined, rh)).status).toBe(404)
    expect((await t.call('GET', `/api/sheets/${eventWhere("status = 'demande'")}`, undefined, admin)).status).toBe(404)
  })
})

describe('US1 : jamais de donnée financière, pour aucun rôle', () => {
  it.each([...ALL_ROLES.filter(([r]) => r !== 'employe_terrain'), ['employe_terrain', 'serveur'] as const])('%s %s : aucun champ de prix, de montant ou de marge', async (role, sub) => {
    const cookie = await t.loginAs(t.emailOf(role, sub))
    const events = t.db.prepare("SELECT id FROM events WHERE status IN ('commande','en_cours','cloture')").all() as { id: string }[]
    // Un employé terrain ne lit que les fiches où il est affecté : on teste celle qui le concerne.
    const mine = events.filter((e) => role !== 'employe_terrain' || t.db.prepare('SELECT 1 FROM assignments WHERE event_id = ? AND user_id = ?').get(e.id, userId(t.emailOf(role, sub))))
    expect(mine.length).toBeGreaterThan(0)
    for (const e of mine.slice(0, 8)) {
      const r = await t.call('GET', `/api/sheets/${e.id}`, undefined, cookie)
      expect(r.status).toBe(200)
      expect(r.raw).not.toMatch(FINANCIAL)
    }
  })
})

describe('US1 : accès selon le rôle', () => {
  it('6.1 et 6.6 : ni cuisinier ni chauffeur n’ouvrent la fiche d’un événement, même affectés', async () => {
    for (const sub of ['cuisinier', 'chauffeur']) {
      const cookie = await t.loginAs(t.emailOf('employe_terrain', sub))
      for (const e of t.db.prepare("SELECT id FROM events WHERE status IN ('commande','en_cours')").all() as { id: string }[]) expect((await t.call('GET', `/api/sheets/${e.id}`, undefined, cookie)).status).toBe(403)
    }
  })
  it('un employé de terrain ne voit que les fiches des événements où il est affecté', async () => {
    const cookie = await t.loginAs(t.emailOf('employe_terrain', 'serveur'))
    const hugo = userId(t.emailOf('employe_terrain', 'serveur'))
    const mine = (t.db.prepare("SELECT e.id FROM assignments a JOIN events e ON e.id = a.event_id WHERE a.user_id = ? AND e.status IN ('commande','en_cours','cloture')").all(hugo) as { id: string }[])
    expect(mine.length).toBeGreaterThan(0)
    expect((await t.call('GET', `/api/sheets/${mine[0].id}`, undefined, cookie)).status).toBe(200)
    const others = t.db.prepare("SELECT id FROM events WHERE status IN ('commande','en_cours','cloture') AND id NOT IN (SELECT event_id FROM assignments WHERE user_id = ?)").all(hugo) as { id: string }[]
    expect(others.length).toBeGreaterThan(3)
    for (const o of others.slice(0, 5)) {
      const r = await t.call('GET', `/api/sheets/${o.id}`, undefined, cookie)
      expect(r.status).toBe(403)
      expect(r.raw).not.toMatch(/Fleurus|menu|location/)
    }
  })
  it.each(['rh_logistique', 'responsable_cuisine', 'maitre_hotel', 'facturation', 'commercial', 'admin_ceo'])('%s : lit n’importe quelle fiche confirmée', async (role) => {
    const cookie = await t.loginAs(t.emailOf(role))
    expect((await t.call('GET', `/api/sheets/${eventWhere("status = 'commande' AND id NOT IN (SELECT event_id FROM assignments)")}`, undefined, cookie)).status).toBe(200)
  })
  it('sans connexion : 401', async () => {
    expect((await t.call('GET', '/api/sheets/x')).status).toBe(401)
  })
})

describe('Démarrer et clôturer un événement', () => {
  it('le maître d’hôtel affecté démarre le jour J, puis clôture ; la facturation est prévenue ; tout est tracé', async () => {
    const id = await createOrderedEvent(t, todayIso(), { start: '16:00', end: '20:00' })
    const thomas = userId(t.emailOf('maitre_hotel'))
    await t.call('POST', `/api/assignments/events/${id}`, { userId: thomas }, rh)
    const mh = await t.loginAs(t.emailOf('maitre_hotel'))
    const sheet = (await t.call('GET', `/api/sheets/${id}`, undefined, mh)).body
    expect(sheet.actions).toMatchObject({ canStart: true, canClose: false, assignedMaitreHotel: true })
    expect((await t.call('POST', `/api/sheets/${id}/close`, {}, mh)).status).toBe(409) // pas encore démarré
    expect((await t.call('POST', `/api/sheets/${id}/start`, {}, mh)).status).toBe(200)
    expect((await t.call('GET', `/api/sheets/${id}`, undefined, mh)).body.actions).toMatchObject({ canStart: false, canClose: true })
    expect((await t.call('POST', `/api/sheets/${id}/close`, {}, mh)).status).toBe(200)
    expect(t.db.prepare('SELECT status FROM events WHERE id = ?').get(id)).toEqual({ status: 'cloture' })
    const history = (await t.call('GET', `/api/events/${id}/history`, undefined, admin)).body as any[]
    expect(history.filter((h) => h.field === 'status').map((h) => h.newValue)).toEqual(expect.arrayContaining(['en_cours', 'cloture']))
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE kind = 'cloture' AND event_id = ?").get(id)).toEqual({ n: 1 })
  })

  it('on ne démarre pas avant le jour J ; un maître d’hôtel non affecté, le commercial et le terrain ne démarrent pas', async () => {
    const future = await createOrderedEvent(t, addDays(todayIso(), 40))
    const thomas = userId(t.emailOf('maitre_hotel'))
    await t.call('POST', `/api/assignments/events/${future}`, { userId: thomas }, rh)
    const mh = await t.loginAs(t.emailOf('maitre_hotel'))
    const early = await t.call('POST', `/api/sheets/${future}/start`, {}, mh)
    expect(early.status).toBe(409)
    expect(early.body.error).toContain('jour J')
    expect((await t.call('POST', `/api/sheets/${future}/start`, {}, admin)).status).toBe(409) // admin aussi : jour J seulement

    const today = await createOrderedEvent(t, todayIso(), { start: '08:00', end: '09:00', guests: 10 })
    expect((await t.call('POST', `/api/sheets/${today}/start`, {}, mh)).status).toBe(409) // Thomas n'est pas affecté à celui-là
    expect((await t.call('POST', `/api/sheets/${today}/start`, {}, await t.loginAs(t.emailOf('commercial')))).status).toBe(409)
    expect((await t.call('POST', `/api/sheets/${today}/start`, {}, await t.loginAs(t.emailOf('employe_terrain', 'serveur')))).status).toBe(403)
    expect((await t.call('POST', `/api/sheets/${today}/start`, {}, admin)).status).toBe(200) // admin_ceo : le jour J
  })

  it('le commercial et l’admin peuvent clôturer un événement En cours ; le terrain et le RH non', async () => {
    const id = await createOrderedEvent(t, todayIso(), { start: '07:00', end: '08:00', guests: 10 })
    await t.call('POST', `/api/sheets/${id}/start`, {}, admin)
    expect((await t.call('POST', `/api/sheets/${id}/close`, {}, rh)).status).toBe(409)
    expect((await t.call('POST', `/api/sheets/${id}/close`, {}, await t.loginAs(t.emailOf('employe_terrain', 'chauffeur')))).status).toBe(403)
    expect((await t.call('POST', `/api/sheets/${id}/close`, {}, await t.loginAs(t.emailOf('commercial')))).status).toBe(200)
    expect(t.db.prepare('SELECT status FROM events WHERE id = ?').get(id)).toEqual({ status: 'cloture' })
  })
})
