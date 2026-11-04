// US2 : rapport d'événement. Brouillon, envoi, visibilité par rôle, notification, consultation depuis la facture.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { todayIso } from '../src/domain/format.ts'
import { ALL_ROLES, createOrderedEvent, startTestApi, type TestApi } from './testkit.ts'

let t: TestApi
let rh: string
let admin: string
let thomas: string
let commercial: string
let billing: string
beforeAll(async () => {
  t = await startTestApi()
  rh = await t.loginAs(t.emailOf('rh_logistique'))
  admin = await t.loginAs(t.emailOf('admin_ceo'))
  thomas = await t.loginAs(t.emailOf('maitre_hotel'))
  commercial = await t.loginAs(t.emailOf('commercial'))
  billing = await t.loginAs(t.emailOf('facturation'))
})
afterAll(() => t.close())

const userId = (email: string) => (t.db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string }).id

// Événement du jour où Thomas est le maître d'hôtel affecté, à un créneau libre.
let slot = 0
async function myEvent(started: boolean) {
  const h = String(1 + slot++).padStart(2, '0')
  const id = await createOrderedEvent(t, todayIso(), { start: `${h}:00`, end: `${h}:30`, guests: 10 })
  expect((await t.call('POST', `/api/assignments/events/${id}`, { userId: userId(t.emailOf('maitre_hotel')) }, rh)).status).toBe(201)
  if (started) expect((await t.call('POST', `/api/sheets/${id}/start`, {}, thomas)).status).toBe(200)
  return id
}
const draft = { course: 'Service sans accroc.', incidents: 'Un verre cassé.', clientRemarks: 'Très satisfait.', gaps: '12 convives au lieu de 10.' }

describe('US2 : création du rapport', () => {
  it('impossible tant que l’événement est seulement Commandé', async () => {
    const id = await myEvent(false)
    const r = await t.call('PUT', `/api/reports/event/${id}`, draft, thomas)
    expect(r.status).toBe(409)
    expect(r.body.error).toContain('démarré')
    expect((await t.call('GET', `/api/reports/event/${id}`, undefined, thomas)).body).toMatchObject({ report: null, canWrite: false })
  })

  it('possible quand l’événement est En cours : brouillon enregistrable, modifiable, puis envoyé', async () => {
    const id = await myEvent(true)
    expect((await t.call('GET', `/api/reports/event/${id}`, undefined, thomas)).body.canWrite).toBe(true)
    const saved = await t.call('PUT', `/api/reports/event/${id}`, { course: 'Début du service.' }, thomas)
    expect(saved.status).toBe(200)
    expect(saved.body.report).toMatchObject({ status: 'brouillon', course: 'Début du service.', incidents: '' })
    const updated = await t.call('PUT', `/api/reports/event/${id}`, draft, thomas)
    expect(updated.body.report).toMatchObject({ status: 'brouillon', course: draft.course, gaps: draft.gaps })
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM event_reports WHERE event_id = ?').get(id)).toEqual({ n: 1 }) // un seul rapport par événement
    const sent = await t.call('POST', `/api/reports/event/${id}/send`, {}, thomas)
    expect(sent.status).toBe(200)
    expect(sent.body.report).toMatchObject({ status: 'envoye', sentAt: expect.any(String) })
  })

  it('possible aussi quand l’événement est Clôturé', async () => {
    const id = await myEvent(true)
    expect((await t.call('POST', `/api/sheets/${id}/close`, {}, thomas)).status).toBe(200)
    expect((await t.call('PUT', `/api/reports/event/${id}`, draft, thomas)).status).toBe(200)
  })

  it('l’envoi exige le déroulement ; un brouillon est requis ; un rapport envoyé ne se modifie plus', async () => {
    const id = await myEvent(true)
    expect((await t.call('POST', `/api/reports/event/${id}/send`, {}, thomas)).status).toBe(409) // pas de brouillon
    await t.call('PUT', `/api/reports/event/${id}`, { incidents: 'Rien à signaler' }, thomas)
    const noCourse = await t.call('POST', `/api/reports/event/${id}/send`, {}, thomas)
    expect(noCourse.status).toBe(422)
    expect(noCourse.body.error).toContain('déroulement')
    await t.call('PUT', `/api/reports/event/${id}`, draft, thomas)
    expect((await t.call('POST', `/api/reports/event/${id}/send`, {}, thomas)).status).toBe(200)
    expect((await t.call('PUT', `/api/reports/event/${id}`, { course: 'Retouche' }, thomas)).status).toBe(409)
    expect((await t.call('POST', `/api/reports/event/${id}/send`, {}, thomas)).status).toBe(409)
  })

  it('refuse un champ trop long (422)', async () => {
    const id = await myEvent(true)
    expect((await t.call('PUT', `/api/reports/event/${id}`, { course: 'x'.repeat(4001) }, thomas)).status).toBe(422)
  })
})

describe('US2 : qui peut rédiger, qui peut lire', () => {
  it('un maître d’hôtel NON affecté ne peut ni lire ni rédiger (403) ; ni les autres rôles', async () => {
    const id = await myEvent(true)
    const other = await t.loginAs('maitrehotel2@demo.example.com')
    expect((await t.call('GET', `/api/reports/event/${id}`, undefined, other)).status).toBe(403)
    expect((await t.call('PUT', `/api/reports/event/${id}`, draft, other)).status).toBe(403)
    for (const cookie of [commercial, admin, rh, billing]) {
      expect((await t.call('PUT', `/api/reports/event/${id}`, draft, cookie)).status).toBe(403)
      expect((await t.call('POST', `/api/reports/event/${id}/send`, {}, cookie)).status).toBe(403)
    }
  })

  it('le brouillon reste privé ; une fois envoyé, il est lisible par commercial, RH, admin et facturation, qui sont notifiés', async () => {
    const id = await myEvent(true)
    await t.call('PUT', `/api/reports/event/${id}`, draft, thomas)
    for (const cookie of [commercial, rh, admin, billing]) expect((await t.call('GET', `/api/reports/event/${id}`, undefined, cookie)).body.report).toBeNull() // brouillon invisible
    const before = (await t.call('GET', '/api/notifications', undefined, billing)).body.unread
    await t.call('POST', `/api/reports/event/${id}/send`, {}, thomas)
    for (const cookie of [commercial, rh, admin, billing]) {
      const r = await t.call('GET', `/api/reports/event/${id}`, undefined, cookie)
      expect(r.status).toBe(200)
      expect(r.body.report).toMatchObject({ status: 'envoye', course: draft.course, incidents: draft.incidents, clientRemarks: draft.clientRemarks, gaps: draft.gaps, author: 'Thomas Peeters' })
      expect(r.body.canWrite).toBe(false)
    }
    expect((await t.call('GET', '/api/notifications', undefined, billing)).body.unread).toBe(before + 1)
    for (const email of [t.emailOf('commercial'), t.emailOf('admin_ceo'), t.emailOf('rh_logistique')]) {
      expect(t.db.prepare("SELECT COUNT(*) AS n FROM notifications n JOIN users u ON u.id = n.user_id WHERE u.email = ? AND n.kind = 'rapport' AND n.event_id = ?").get(email, id)).toEqual({ n: 1 })
    }
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM notifications n JOIN users u ON u.id = n.user_id WHERE u.role IN ('responsable_cuisine','employe_terrain') AND n.kind = 'rapport'").get()).toEqual({ n: 0 })
  })

  it('liste des rapports envoyés pour le bureau', async () => {
    const r = await t.call('GET', '/api/reports', undefined, commercial)
    expect(r.status).toBe(200)
    expect(r.body.length).toBeGreaterThanOrEqual(3) // rapports de démonstration des événements clôturés
    expect(r.body.every((x: any) => x.status === 'envoye')).toBe(true)
    expect(r.body.some((x: any) => x.hasIncidents)).toBe(true)
  })

  it.each(ALL_ROLES.filter(([role]) => !['maitre_hotel', 'commercial', 'rh_logistique', 'admin_ceo', 'facturation'].includes(role)))('%s %s : 403', async (role, sub) => {
    const cookie = await t.loginAs(t.emailOf(role, sub))
    const id = (t.db.prepare("SELECT id FROM events WHERE status = 'cloture' LIMIT 1").get() as { id: string }).id
    expect((await t.call('GET', '/api/reports', undefined, cookie)).status).toBe(403)
    expect((await t.call('GET', `/api/reports/event/${id}`, undefined, cookie)).status).toBe(403)
  })
  it('responsable cuisine : 403 aussi', async () => {
    const cookie = await t.loginAs(t.emailOf('responsable_cuisine'))
    expect((await t.call('GET', '/api/reports', undefined, cookie)).status).toBe(403)
  })
  it('aucune donnée financière dans les rapports', async () => {
    const r = await t.call('GET', '/api/reports', undefined, billing)
    expect(r.raw).not.toMatch(/price|prix|€|montant|total/i)
  })
})

describe('US2 : rapport consultable depuis la facture avant l’émission (US8)', () => {
  it('la facture d’un dossier clôturé contient le rapport envoyé, ou null', async () => {
    const withReport = (t.db.prepare("SELECT e.id FROM events e JOIN event_reports r ON r.event_id = e.id WHERE e.status = 'cloture' AND r.status = 'envoye' AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.event_id = e.id) LIMIT 1").get() as { id: string }).id
    const inv = (await t.call('GET', `/api/invoices/event/${withReport}`, undefined, billing)).body
    expect(inv.report).toMatchObject({ course: expect.any(String), author: expect.any(String) })
    const id = await myEvent(true)
    await t.call('POST', `/api/sheets/${id}/close`, {}, thomas)
    expect((await t.call('GET', `/api/invoices/event/${id}`, undefined, billing)).body.report).toBeNull() // pas de rapport envoyé : aucun brouillon n'est exposé
    await t.call('PUT', `/api/reports/event/${id}`, draft, thomas)
    expect((await t.call('GET', `/api/invoices/event/${id}`, undefined, billing)).body.report).toBeNull()
  })
})
