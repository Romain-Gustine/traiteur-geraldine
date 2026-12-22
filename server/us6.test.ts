// US6 : modification d'une commande à la dernière minute (date limite J-7, demande en attente, notifications, historique).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addDays } from '../src/domain/dates.ts'
import { todayIso } from '../src/domain/format.ts'
import { ALL_ROLES, createOrderedEvent, startTestApi, type TestApi } from './testkit.ts'

let t: TestApi
let commercial: string
let admin: string
let rh: string
let cuisine: string
let hugo: string
beforeAll(async () => {
  t = await startTestApi()
  commercial = await t.loginAs(t.emailOf('commercial'))
  admin = await t.loginAs(t.emailOf('admin_ceo'))
  rh = await t.loginAs(t.emailOf('rh_logistique'))
  cuisine = await t.loginAs(t.emailOf('responsable_cuisine'))
  hugo = await t.loginAs(t.emailOf('employe_terrain', 'serveur'))
})
afterAll(() => t.close())

const userId = (email: string) => (t.db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string }).id
const FAR = (offset = 0) => addDays(todayIso(), 25 + offset) // dates distinctes : les affectations d'un test ne gênent pas les autres
const NEAR = () => addDays(todayIso(), 3)
const linesOf = async (id: string) => (await t.call('GET', `/api/events/${id}/lines`, undefined, commercial)).body as any[]
const notifsOf = (email: string, eventId: string) => t.db.prepare('SELECT title, body FROM notifications WHERE user_id = ? AND event_id = ? ORDER BY created_at').all(userId(email), eventId) as { title: string; body: string }[]

describe('US6 : modification directe (jusqu’à J-7)', () => {
  it('applique les changements sur la fiche, une seule fois : le planning et la fiche lisent la même valeur', async () => {
    const id = await createOrderedEvent(t, FAR(1), { start: '15:00', end: '20:00', guests: 40 })
    expect((await t.call('POST', `/api/assignments/events/${id}`, { userId: userId(t.emailOf('employe_terrain', 'serveur')) }, rh)).status).toBe(201)
    const line = (await linesOf(id))[0]
    const r = await t.call('POST', `/api/events/${id}/modify`, { fields: { guestCount: 55, startTime: '14:00', location: 'Nouvelle adresse 5, 1000 Bruxelles' }, lines: [{ op: 'update', lineId: line.id, quantity: 55 }] }, commercial)
    expect(r.status).toBe(200)
    expect(r.body.applied).toBe(true)
    expect(r.body.changes).toEqual(expect.arrayContaining(['Nombre de personnes : 40 → 55', 'Heure de début : 15:00 → 14:00']))
    const ev = (await t.call('GET', `/api/events/${id}`, undefined, commercial)).body
    expect(ev).toMatchObject({ guestCount: 55, startTime: '14:00', endTime: '20:00', location: 'Nouvelle adresse 5, 1000 Bruxelles' })
    // une seule source : la fiche simplifiée et le planning de la personne affectée affichent la même heure
    const sheet = (await t.call('GET', `/api/sheets/${id}`, undefined, hugo)).body
    expect(sheet).toMatchObject({ startTime: '14:00', guestCount: 55, location: 'Nouvelle adresse 5, 1000 Bruxelles' })
    expect(sheet.menu[0].quantity).toBe(55)
    const plan = (await t.call('GET', '/api/planning?range=upcoming', undefined, hugo)).body.items.find((i: any) => i.eventId === id)
    expect(plan).toMatchObject({ startTime: '14:00', location: 'Nouvelle adresse 5, 1000 Bruxelles' })
  })

  it('les besoins non modifiés à la main suivent le nombre de personnes ; ceux modifiés à la main sont conservés', async () => {
    const auto = await createOrderedEvent(t, FAR(2), { guests: 40, withNeeds: true })
    const suggestion = (await t.call('GET', `/api/events/${auto}/needs`, undefined, commercial)).body.suggestion
    await t.call('PUT', `/api/events/${auto}/needs`, { needs: suggestion }, commercial) // identique à la proposition : customized = 0
    await t.call('POST', `/api/events/${auto}/modify`, { fields: { guestCount: 100 } }, commercial)
    expect((await t.call('GET', `/api/events/${auto}/needs`, undefined, commercial)).body.needs).toEqual({ serveur: 4, cuisinier: 3, chauffeur: 1, vehicule: 1 })
    const manual = await createOrderedEvent(t, FAR(3), { guests: 40, withNeeds: true })
    await t.call('PUT', `/api/events/${manual}/needs`, { needs: { serveur: 9, cuisinier: 1, chauffeur: 1, vehicule: 1 } }, commercial)
    await t.call('POST', `/api/events/${manual}/modify`, { fields: { guestCount: 100 } }, commercial)
    expect((await t.call('GET', `/api/events/${manual}/needs`, undefined, commercial)).body.needs.serveur).toBe(9)
  })

  it('historique complet : qui, quoi, quand, ancienne et nouvelle valeur', async () => {
    const id = await createOrderedEvent(t, FAR(), { start: '12:00', end: '16:00', guests: 30 })
    await t.call('POST', `/api/events/${id}/modify`, { fields: { endTime: '17:30', guestCount: 35 } }, commercial)
    const h = (await t.call('GET', `/api/events/${id}/history`, undefined, admin)).body as any[]
    expect(h.find((x) => x.field === 'end_time')).toMatchObject({ oldValue: '16:00', newValue: '17:30', changedBy: 'Sophie Renard' })
    expect(h.find((x) => x.field === 'guest_count')).toMatchObject({ oldValue: '30', newValue: '35' })
    expect(h.find((x) => x.field === 'end_time').changedAt).toBeTruthy()
  })

  it('notifie cuisine et RH (tout) et les employés affectés (horaire et lieu seulement), avec l’ancienne et la nouvelle valeur, sans aucun prix', async () => {
    const id = await createOrderedEvent(t, FAR(4), { start: '12:00', end: '16:00', guests: 30 })
    expect((await t.call('POST', `/api/assignments/events/${id}`, { userId: userId(t.emailOf('employe_terrain', 'serveur')) }, rh)).status).toBe(201)
    const line = (await linesOf(id))[0]
    await t.call('POST', `/api/events/${id}/modify`, { fields: { startTime: '11:00', guestCount: 45 }, lines: [{ op: 'update', lineId: line.id, quantity: 45, unitPrice: 25 }] }, commercial)
    const nadia = notifsOf(t.emailOf('responsable_cuisine'), id)
    expect(nadia).toHaveLength(1)
    expect(nadia[0].body).toContain('Nombre de personnes : 30 → 45')
    expect(nadia[0].body).toContain('Heure de début : 12:00 → 11:00')
    expect(nadia[0].body).toContain('quantité 30 → 45')
    expect(notifsOf(t.emailOf('rh_logistique'), id)).toHaveLength(1)
    const luc = notifsOf(t.emailOf('employe_terrain', 'serveur'), id).filter((n) => n.title.startsWith('Modification'))
    expect(luc).toHaveLength(1)
    expect(luc[0].body).toBe('Heure de début : 12:00 → 11:00') // pas le nombre de personnes, pas les quantités
    for (const n of [...nadia, ...luc]) expect(n.body + n.title).not.toMatch(/€|prix|price/i) // aucune donnée financière
    // personne d'autre n'est prévenu (facturation, par exemple)
    expect(notifsOf(t.emailOf('facturation'), id)).toHaveLength(0)
  })

  it('ne change rien si les valeurs sont identiques, refuse un devis vidé et une valeur invalide', async () => {
    const id = await createOrderedEvent(t, FAR(), { start: '12:00', end: '16:00', guests: 30 })
    expect((await t.call('POST', `/api/events/${id}/modify`, { fields: { guestCount: 30 } }, commercial)).status).toBe(422)
    const line = (await linesOf(id))[0]
    const empty = await t.call('POST', `/api/events/${id}/modify`, { lines: [{ op: 'remove', lineId: line.id }] }, commercial)
    expect(empty.status).toBe(422)
    expect(empty.body.error).toContain('vide')
    expect((await t.call('POST', `/api/events/${id}/modify`, { fields: { guestCount: -2 } }, commercial)).status).toBe(422)
    expect((await t.call('POST', `/api/events/${id}/modify`, { fields: { startTime: '25:00' } }, commercial)).status).toBe(422)
    expect((await t.call('POST', `/api/events/${id}/modify`, {}, commercial)).status).toBe(422)
  })

  it('ajoute et retire des lignes', async () => {
    const id = await createOrderedEvent(t, FAR(), { guests: 30 })
    const product = (await t.call('GET', '/api/products', undefined, commercial)).body.find((p: any) => p.name === 'Boissons softs et eaux')
    const added = await t.call('POST', `/api/events/${id}/modify`, { lines: [{ op: 'add', productId: product.id, quantity: 30, unitPrice: 3.5 }] }, commercial)
    expect(added.status).toBe(200)
    const lines = await linesOf(id)
    expect(lines).toHaveLength(2)
    expect((await t.call('POST', `/api/events/${id}/modify`, { lines: [{ op: 'remove', lineId: lines[1].id }] }, commercial)).status).toBe(200)
    expect(await linesOf(id)).toHaveLength(1)
  })
})

describe('US6 : contrôles relancés (prix minimum, faisabilité)', () => {
  it('un prix sous le minimum n’est pas refusé : il part en demande au CEO, même avant J-7 ; l’admin peut le passer avec un motif tracé', async () => {
    const id = await createOrderedEvent(t, FAR(), { guests: 30 })
    const line = (await linesOf(id))[0]
    const blocked = await t.call('POST', `/api/events/${id}/modify`, { lines: [{ op: 'update', lineId: line.id, unitPrice: 10 }] }, commercial)
    expect(blocked.status).toBe(202)
    const asked = ((await t.call('GET', '/api/changes', undefined, admin)).body as any[]).find((c) => c.id === blocked.body.requestId)
    expect(asked).toMatchObject({ needsCeo: true, canDecide: true })
    expect((await t.call('POST', `/api/changes/${asked.id}/accept`, {}, admin)).status).toBe(422) // motif de dérogation obligatoire
    expect((await t.call('POST', `/api/changes/${asked.id}/refuse`, { reason: 'Prix trop bas' }, admin)).status).toBe(200)
    expect((await linesOf(id))[0].unitPrice).toBe(24)
    const asAdmin = await t.call('POST', `/api/events/${id}/modify`, { lines: [{ op: 'update', lineId: line.id, unitPrice: 18 }], priceOverrideReason: 'Geste de dernière minute accordé par le CEO' }, admin)
    expect(asAdmin.status).toBe(200)
    expect((await linesOf(id))[0]).toMatchObject({ unitPrice: 18 })
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM price_overrides WHERE quote_line_id = ? AND status = 'accordee'").get(line.id)).toEqual({ n: 1 })
    const h = (await t.call('GET', `/api/events/${id}/history`, undefined, admin)).body as any[]
    expect(h.some((x) => x.field === 'derogation' && x.newValue.includes('Geste de dernière minute'))).toBe(true)
  })

  it('un dépassement de ressources ne bloque pas : message explicatif sur la fiche', async () => {
    const id = await createOrderedEvent(t, FAR(), { guests: 30, withNeeds: true })
    const r = await t.call('POST', `/api/events/${id}/modify`, { fields: { guestCount: 1500 } }, commercial)
    expect(r.status).toBe(200)
    expect(r.body.warnings.join(' ')).toMatch(/Il manque \d+ serveurs/)
    const info = (await t.call('GET', `/api/events/${id}/modification`, undefined, commercial)).body
    expect(info.warnings.length).toBeGreaterThan(0)
    expect((await t.call('GET', `/api/events/${id}`, undefined, commercial)).body.status).toBe('commande')
  })
})

describe('US6 : au-delà de la date limite (moins de 7 jours)', () => {
  it('le commercial crée une demande en attente (rien ne change) ; l’admin est prévenu', async () => {
    const id = await createOrderedEvent(t, NEAR(), { start: '12:00', end: '16:00', guests: 30 })
    const info = (await t.call('GET', `/api/events/${id}/modification`, undefined, commercial)).body
    expect(info).toMatchObject({ mode: 'demande', daysBefore: 3, deadlineDays: 7 })
    const r = await t.call('POST', `/api/events/${id}/modify`, { fields: { startTime: '10:00' } }, commercial)
    expect(r.status).toBe(202)
    expect(r.body.applied).toBe(false)
    expect((await t.call('GET', `/api/events/${id}`, undefined, commercial)).body.startTime).toBe('12:00')
    expect(notifsOf(t.emailOf('admin_ceo'), id).some((n) => n.title.startsWith('Demande de modification'))).toBe(true)
    expect(notifsOf(t.emailOf('responsable_cuisine'), id)).toHaveLength(0) // personne n'est prévenu tant que ce n'est pas appliqué
    const pending = (await t.call('GET', '/api/changes', undefined, admin)).body as any[]
    expect(pending.find((p) => p.eventId === id)).toMatchObject({ status: 'en_attente', requestedBy: 'Sophie Renard', lines: ['Heure de début : 12:00 → 10:00'] })
  })

  it('l’admin accepte : la modification s’applique, tout est notifié et tracé ; le commercial ne peut pas accepter', async () => {
    const id = await createOrderedEvent(t, NEAR(), { start: '12:00', end: '16:00', guests: 30 })
    const reqId = (await t.call('POST', `/api/events/${id}/modify`, { fields: { startTime: '10:00', location: 'Rue Urgente 1, 1000 Bruxelles' } }, commercial)).body.requestId
    expect((await t.call('POST', `/api/changes/${reqId}/accept`, {}, commercial)).status).toBe(403)
    expect((await t.call('POST', `/api/changes/${reqId}/accept`, {}, admin)).status).toBe(200)
    expect((await t.call('GET', `/api/events/${id}`, undefined, commercial)).body).toMatchObject({ startTime: '10:00', location: 'Rue Urgente 1, 1000 Bruxelles' })
    expect(notifsOf(t.emailOf('responsable_cuisine'), id)[0].body).toContain('Heure de début : 12:00 → 10:00')
    expect(notifsOf(t.emailOf('commercial'), id).some((n) => n.title.startsWith('Demande acceptée'))).toBe(true)
    const h = (await t.call('GET', `/api/events/${id}/history`, undefined, admin)).body as any[]
    expect(h.some((x) => x.field === 'start_time' && x.changedBy === 'Marc Lambert')).toBe(true)
    expect(h.some((x) => x.field === 'demande_modification' && x.newValue.includes('acceptée'))).toBe(true)
    expect((await t.call('POST', `/api/changes/${reqId}/accept`, {}, admin)).status).toBe(409) // déjà traitée
  })

  it('l’admin refuse avec un motif obligatoire ; le commercial le reçoit ; rien ne change', async () => {
    const id = await createOrderedEvent(t, NEAR(), { start: '12:00', end: '16:00', guests: 30 })
    const reqId = (await t.call('POST', `/api/events/${id}/modify`, { fields: { guestCount: 60 } }, commercial)).body.requestId
    expect((await t.call('POST', `/api/changes/${reqId}/refuse`, { reason: ' ' }, admin)).status).toBe(422)
    expect((await t.call('POST', `/api/changes/${reqId}/refuse`, { reason: 'Pas assez de personnel ce jour-là' }, commercial)).status).toBe(403)
    expect((await t.call('POST', `/api/changes/${reqId}/refuse`, { reason: 'Pas assez de personnel ce jour-là' }, admin)).status).toBe(200)
    expect((await t.call('GET', `/api/events/${id}`, undefined, commercial)).body.guestCount).toBe(30)
    const n = notifsOf(t.emailOf('commercial'), id).find((x) => x.title.startsWith('Demande refusée'))
    expect(n?.body).toContain('Pas assez de personnel')
  })

  it('l’admin modifie directement, même à moins de 7 jours, avec trace', async () => {
    const id = await createOrderedEvent(t, NEAR(), { start: '12:00', end: '16:00', guests: 30 })
    expect((await t.call('GET', `/api/events/${id}/modification`, undefined, admin)).body.mode).toBe('direct')
    expect((await t.call('POST', `/api/events/${id}/modify`, { fields: { endTime: '18:00' } }, admin)).status).toBe(200)
    const h = (await t.call('GET', `/api/events/${id}/history`, undefined, admin)).body as any[]
    expect(h.find((x) => x.field === 'end_time')).toMatchObject({ newValue: '18:00', changedBy: 'Marc Lambert' })
  })

  it('la date limite est un paramètre', async () => {
    const id = await createOrderedEvent(t, addDays(todayIso(), 10), { guests: 30 })
    expect((await t.call('GET', `/api/events/${id}/modification`, undefined, commercial)).body.mode).toBe('direct')
    t.db.prepare("INSERT INTO settings (key, value) VALUES ('modification_deadline_days', '14') ON CONFLICT (key) DO UPDATE SET value = '14'").run()
    expect((await t.call('GET', `/api/events/${id}/modification`, undefined, commercial)).body).toMatchObject({ mode: 'demande', deadlineDays: 14 })
    t.db.prepare("DELETE FROM settings WHERE key = 'modification_deadline_days'").run()
  })

  it('seuls les dossiers Commandé se modifient ici', async () => {
    const devis = (t.db.prepare("SELECT id FROM events WHERE status = 'devis' LIMIT 1").get() as { id: string }).id
    expect((await t.call('POST', `/api/events/${devis}/modify`, { fields: { guestCount: 5 } }, admin)).status).toBe(409)
    const cloture = (t.db.prepare("SELECT id FROM events WHERE status = 'cloture' LIMIT 1").get() as { id: string }).id
    expect((await t.call('POST', `/api/events/${cloture}/modify`, { fields: { guestCount: 5 } }, admin)).status).toBe(409)
  })
})

describe('US6 : droits d’accès et notifications personnelles', () => {
  it.each(ALL_ROLES.filter(([role]) => role !== 'admin_ceo' && role !== 'commercial'))('%s : 403 sur la modification et les demandes', async (role, sub) => {
    const cookie = await t.loginAs(t.emailOf(role, sub))
    const id = (t.db.prepare("SELECT id FROM events WHERE status = 'commande' LIMIT 1").get() as { id: string }).id
    for (const [method, path, body] of [
      ['GET', `/api/events/${id}/modification`, undefined],
      ['POST', `/api/events/${id}/modify`, { fields: { guestCount: 5 } }],
      ...(role === 'responsable_evenementiel' ? [] : [['GET', '/api/changes', undefined]]), // 6.3 : lecture sans prix (v2.test.ts)
      ['POST', '/api/changes/x/accept', {}],
      ['POST', '/api/changes/x/refuse', { reason: 'non' }],
    ] as [string, string, unknown][]) expect((await t.call(method, path, body, cookie)).status, `${method} ${path}`).toBe(403)
  })

  it('chacun ne lit et ne marque que ses propres notifications', async () => {
    const id = await createOrderedEvent(t, FAR(), { guests: 30 })
    await t.call('POST', `/api/events/${id}/modify`, { fields: { guestCount: 31 } }, commercial)
    const mine = (await t.call('GET', '/api/notifications', undefined, cuisine)).body
    expect(mine.unread).toBeGreaterThan(0)
    const n = mine.items.find((x: any) => x.eventId === id)
    expect(n.read).toBe(false)
    expect((await t.call('POST', `/api/notifications/${n.id}/read`, {}, rh)).status).toBe(404) // pas la sienne
    expect((await t.call('POST', `/api/notifications/${n.id}/read`, {}, cuisine)).status).toBe(200)
    expect((await t.call('GET', '/api/notifications', undefined, cuisine)).body.items.find((x: any) => x.id === n.id).read).toBe(true)
    await t.call('POST', '/api/notifications/read-all', {}, cuisine)
    expect((await t.call('GET', '/api/notifications', undefined, cuisine)).body.unread).toBe(0)
    expect((await t.call('GET', '/api/notifications')).status).toBe(401)
  })
})
