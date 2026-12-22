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
let lead: string
beforeAll(async () => {
  t = await startTestApi()
  rh = await t.loginAs(t.emailOf('rh_logistique'))
  admin = await t.loginAs(t.emailOf('admin_ceo'))
  thomas = await t.loginAs(t.emailOf('maitre_hotel'))
  commercial = await t.loginAs(t.emailOf('commercial'))
  billing = await t.loginAs(t.emailOf('facturation'))
  lead = await t.loginAs(t.emailOf('responsable_evenementiel'))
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
const draft = { course: 'Service sans accroc.', clientRemarks: 'Très satisfait.', gaps: '12 convives au lieu de 10.' }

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
    expect(saved.body.report).toMatchObject({ status: 'brouillon', course: 'Début du service.', gaps: '' })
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
    await t.call('PUT', `/api/reports/event/${id}`, { gaps: 'Rien à signaler' }, thomas)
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

  it('le brouillon reste privé ; envoyé, il est lu par le CEO et le responsable événementiel, qui sont prévenus', async () => {
    const id = await myEvent(true)
    await t.call('PUT', `/api/reports/event/${id}`, draft, thomas)
    for (const cookie of [admin, lead]) expect((await t.call('GET', `/api/reports/event/${id}`, undefined, cookie)).body.report).toBeNull() // brouillon invisible
    expect((await t.call('GET', `/api/reports/event/${id}`, undefined, billing)).body).toEqual({ received: false })
    await t.call('POST', `/api/reports/event/${id}/send`, {}, thomas)
    for (const cookie of [admin, lead]) {
      const r = await t.call('GET', `/api/reports/event/${id}`, undefined, cookie)
      expect(r.body.report).toMatchObject({ status: 'envoye', course: draft.course, clientRemarks: draft.clientRemarks, gaps: draft.gaps, author: 'Thomas Peeters' })
      expect(r.body.canWrite).toBe(false)
    }
    // La facturation sait seulement que le rapport est reçu ; le commercial et les RH n'en reçoivent rien.
    expect((await t.call('GET', `/api/reports/event/${id}`, undefined, billing)).body).toEqual({ received: true })
    for (const cookie of [commercial, rh]) {
      const r = await t.call('GET', `/api/reports/event/${id}`, undefined, cookie)
      expect(r.status).toBe(403)
      expect(r.raw).not.toContain('sans accroc')
    }
    const told = (t.db.prepare("SELECT DISTINCT u.role FROM notifications n JOIN users u ON u.id = n.user_id WHERE n.kind = 'rapport' AND n.event_id = ? ORDER BY 1").all(id) as { role: string }[]).map((x) => x.role)
    expect(told).toEqual(['admin_ceo', 'responsable_evenementiel'])
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM notifications n JOIN users u ON u.id = n.user_id WHERE u.role IN ('commercial','responsable_cuisine') AND n.kind LIKE 'rapport%'").get()).toEqual({ n: 0 })
  })

  it('un incident de livraison arrive aussi chez les RH, sans le rapport ; un incident « client » ne leur arrive pas', async () => {
    const id = await myEvent(true)
    const path = `/api/reports/event/${id}/incidents`
    expect((await t.call('POST', path, { kind: 'bidon', text: 'x' }, thomas)).status).toBe(422)
    expect((await t.call('POST', path, { kind: 'client', text: '  ' }, thomas)).status).toBe(422)
    expect((await t.call('POST', path, { kind: 'client', text: 'Client mécontent du vin' }, lead)).status).toBe(201)
    expect((await t.call('GET', `/api/reports/event/${id}`, undefined, rh)).status).toBe(403)
    expect((await t.call('POST', path, { kind: 'livraison', text: 'Camion bloqué' }, thomas)).status).toBe(201)
    const seen = await t.call('GET', `/api/reports/event/${id}`, undefined, rh)
    expect(Object.keys(seen.body)).toEqual(['incidents'])
    expect(seen.body.incidents.map((i: any) => i.text)).toEqual(['Camion bloqué'])
    for (const cookie of [commercial, rh, billing]) expect((await t.call('POST', path, { kind: 'autre', text: 'x' }, cookie)).status).toBe(403)
  })

  it('photos : type vérifié sur le contenu, taille et nombre limités, lecture réservée aux lecteurs du rapport', async () => {
    const id = await myEvent(true)
    const jpeg = (size = 64) => { const b = new Uint8Array(size); b.set([0xff, 0xd8, 0xff, 0xe0]); return b }
    const post = (body: Uint8Array, cookie: string, type = 'image/jpeg') => t.upload(`/api/reports/event/${id}/photos`, body, type, cookie)
    expect((await post(new TextEncoder().encode('<svg onload="alert(1)"/>'), thomas)).status).toBe(415) // le nom et le type annoncés ne comptent pas
    expect((await post(jpeg(5 * 1024 * 1024 + 2), thomas)).status).toBe(413)
    expect((await post(jpeg(), commercial)).status).toBe(403)
    expect((await post(jpeg(), billing)).status).toBe(403)
    const added = await post(jpeg(), thomas)
    expect(added.status).toBe(201)
    const photo = `/api/reports/photos/${added.body.photos[0].id}`
    for (const cookie of [thomas, admin, lead]) expect((await t.call('GET', photo, undefined, cookie)).status).toBe(200)
    for (const cookie of [commercial, rh, billing, await t.loginAs('maitrehotel2@demo.example.com')]) expect((await t.call('GET', photo, undefined, cookie)).status).toBe(403)
    expect((await t.call('GET', photo)).status).toBe(401)
    for (let i = 1; i < 6; i++) expect((await post(jpeg(), thomas)).status).toBe(201)
    expect((await post(jpeg(), thomas)).status).toBe(409) // six au maximum
    expect((await t.call('DELETE', photo, undefined, thomas)).status).toBe(200)
    expect((await t.call('GET', photo, undefined, admin)).status).toBe(404)
  })

  it('listes : tout pour le CEO et le responsable événementiel, les siens pour le maître d’hôtel, les seuls incidents pour les RH', async () => {
    const all = (await t.call('GET', '/api/reports', undefined, lead)).body as any[]
    expect(all.length).toBeGreaterThanOrEqual(3)
    expect(all.some((x) => x.incidents.length > 0)).toBe(true)
    const mine = (await t.call('GET', '/api/reports', undefined, thomas)).body as any[]
    expect(mine.length).toBeGreaterThan(0)
    for (const r of mine) expect(t.db.prepare("SELECT 1 FROM assignments WHERE event_id = ? AND user_id = ? AND role_on_event = 'maitre_hotel'").get(r.eventId, userId(t.emailOf('maitre_hotel')))).toBeTruthy()
    const hr = (await t.call('GET', '/api/reports', undefined, rh)).body as any[]
    for (const r of hr) {
      expect(r).toMatchObject({ report: null, photos: [] })
      for (const i of r.incidents) expect(['livraison', 'materiel', 'personnel']).toContain(i.kind)
    }
    for (const cookie of [commercial, billing]) expect((await t.call('GET', '/api/reports', undefined, cookie)).status).toBe(403)
  })

  it.each(ALL_ROLES.filter(([role]) => !['maitre_hotel', 'rh_logistique', 'admin_ceo', 'facturation', 'responsable_evenementiel'].includes(role)))('%s %s : 403', async (role, sub) => {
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
    const r = await t.call('GET', '/api/reports', undefined, admin)
    expect(r.raw).not.toMatch(/price|prix|€|montant|total/i)
  })
})

describe('6.5 : la facture ne contient que « rapport reçu »', () => {
  it('jamais le contenu du rapport', async () => {
    const id = await myEvent(true)
    await t.call('PUT', `/api/reports/event/${id}`, draft, thomas)
    await t.call('POST', `/api/sheets/${id}/close`, {}, thomas)
    const before = await t.call('GET', `/api/invoices/event/${id}`, undefined, billing)
    expect(before.body.reportReceived).toBe(false)
    await t.call('POST', `/api/reports/event/${id}/send`, {}, thomas)
    const after = await t.call('GET', `/api/invoices/event/${id}`, undefined, billing)
    expect(after.body.reportReceived).toBe(true)
    expect(after.raw).not.toContain('sans accroc')
  })
})
