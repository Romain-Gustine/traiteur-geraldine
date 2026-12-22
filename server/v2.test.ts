// V2 finale (retours du 6 novembre) : droits de chaque nouvelle route, et absence de tout montant pour les rôles non autorisés.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addDays } from '../src/domain/dates.ts'
import { todayIso } from '../src/domain/format.ts'
import { ALL_ROLES, createOrderedEvent, startTestApi, type TestApi } from './testkit.ts'

let t: TestApi
const cookies: Record<string, string> = {}
const MONEY = /€|price|prix|montant|marge|margin|cost|amount|unitCost/i
beforeAll(async () => {
  t = await startTestApi()
  for (const [role, sub] of ALL_ROLES) cookies[role] = await t.loginAs(t.emailOf(role, sub))
  for (const sub of ['cuisinier', 'serveur', 'flexi_job']) cookies[sub] = await t.loginAs(t.emailOf('employe_terrain', sub))
})
afterAll(() => t.close())

const EVERYONE = [...ALL_ROLES.map(([r]) => r), 'cuisinier', 'serveur', 'flexi_job'] // employe_terrain = chauffeur
const as = (role: string, method: string, path: string, body?: unknown) => t.call(method, path, body, cookies[role])
const uid = (role: string, sub?: string) => (t.db.prepare('SELECT id FROM users WHERE email = ?').get(t.emailOf(role, sub)) as { id: string }).id
const today = (n = 0) => addDays(todayIso(), n)
const item = (name: string) => (t.db.prepare('SELECT id FROM critical_items WHERE name = ?').get(name) as { id: string }).id
const todayEvent = (guests: number) => (t.db.prepare('SELECT id FROM events WHERE event_date = ? AND guest_count = ?').get(todayIso(), guests) as { id: string }).id
const notifs = (role: string, eventId: string, sub?: string) => t.db.prepare("SELECT title, body FROM notifications WHERE user_id = ? AND event_id = ? AND kind <> 'affectation'").all(uid(role, sub), eventId) as { title: string; body: string }[]
async function onlyFor(allowed: string[], path: string) {
  for (const role of EVERYONE) {
    const r = await as(role, 'GET', path)
    expect(r.status, `${role} ${path}`).toBe(allowed.includes(role) ? 200 : 403)
    if (!allowed.includes(role)) expect(Object.keys(r.body)).toEqual(['error'])
  }
}

describe('Chiffre d’affaires, dérogations et réglages : CEO seulement (6.3, 6.4)', () => {
  it('403 et aucun montant pour tous les autres', async () => {
    for (const path of ['/api/revenue', '/api/settings', '/api/overrides', '/api/dashboard']) await onlyFor(['admin_ceo'], path)
    await onlyFor(['admin_ceo', 'commercial'], '/api/changes') // le commercial suit ses propres demandes
    for (const role of EVERYONE.filter((r) => r !== 'admin_ceo')) {
      expect((await as(role, 'PUT', '/api/settings', { modification_deadline_hours: 1 })).status, role).toBe(403)
      expect((await as(role, 'POST', '/api/overrides/x/accept', {})).status, role).toBe(403)
    }
  })
  it('sans connexion : 401', async () => {
    for (const p of ['/api/revenue', '/api/settings', '/api/overrides', '/api/kitchen', '/api/ops/events', '/api/ops/departures', '/api/ops/material', '/api/planning/tour', '/api/reports']) expect((await t.call('GET', p)).status, p).toBe(401)
  })
  it('le CEO voit le chiffre d’affaires par jour, avec les vrais montants', async () => {
    const r = (await as('admin_ceo', 'GET', '/api/revenue')).body
    expect(r.days).toHaveLength(28)
    const expected = t.db.prepare("SELECT SUM(l.quantity * p.unit_price_cents) / 100.0 AS n FROM events e JOIN quote_lines l ON l.event_id = e.id JOIN quote_line_prices p ON p.quote_line_id = l.id WHERE e.event_date = ? AND e.status IN ('commande','en_cours','cloture')").get(todayIso()) as { n: number }
    expect(r.days.find((x: any) => x.date === todayIso()).amount).toBeCloseTo(expected.n, 2)
  })
  it('les délais se règlent, dans des bornes raisonnables', async () => {
    expect((await as('admin_ceo', 'PUT', '/api/settings', { modification_deadline_hours: -1 })).status).toBe(422)
    expect((await as('admin_ceo', 'PUT', '/api/settings', { modification_deadline_hours: 48 })).body.modification_deadline_hours).toBe(48)
    await as('admin_ceo', 'PUT', '/api/settings', { modification_deadline_hours: 24 })
  })
  it('les éléments retirés de la V2 ne répondent plus (coût de revient, propositions, notes)', async () => {
    const id = todayEvent(60)
    for (const p of [`/api/events/${id}/margin`, `/api/ops/events/${id}`]) expect((await as('admin_ceo', 'GET', p)).status, p).toBe(404)
    expect((await as('rh_logistique', 'POST', `/api/ops/events/${id}/proposals/rh`, {})).status).toBe(404)
  })
})

describe('Cuisine centrale (6.1)', () => {
  const kitchen = ['admin_ceo', 'responsable_cuisine', 'responsable_evenementiel', 'cuisinier', 'flexi_job'] // ce flexi-job est planifié demain en cuisine
  it('réservée à la cuisine et à ceux qui la suivent ; ni prix, ni événement, ni lieu', async () => {
    await onlyFor(kitchen, '/api/kitchen')
    for (const role of kitchen) expect((await as(role, 'GET', '/api/kitchen')).raw).not.toMatch(MONEY)
    const raw = (await as('cuisinier', 'GET', '/api/kitchen')).raw
    expect(raw).not.toMatch(/EV-\d{4}|eventId|location|guest|capacity":\{/)
    for (const e of t.db.prepare("SELECT location FROM events WHERE event_date = ? AND location IS NOT NULL").all(todayIso()) as { location: string }[]) expect(raw).not.toContain(e.location)
  })
  it('plats groupés, avec quantité et heure ; prêts avant le départ', async () => {
    const day = (await as('cuisinier', 'GET', '/api/kitchen')).body.days[0]
    expect(day.day).toBe(todayIso())
    expect(new Set(day.dishes.map((d: any) => d.productId)).size).toBe(day.dishes.length)
    for (const d of day.dishes) expect(d.total).toBe(d.slots.reduce((s: number, x: any) => s + x.quantity, 0))
    const departures = (await as('responsable_cuisine', 'GET', '/api/ops/departures')).body.departures.map((x: any) => x.departure)
    for (const d of day.dishes) for (const s of d.slots) expect(departures).toContain(s.time)
    expect(day.shift).toMatchObject({ start: expect.any(String), end: expect.any(String) })
  })
  it('AUCUNE route ne donne un événement à un cuisinier', async () => {
    const id = todayEvent(60)
    for (const p of ['/api/planning', '/api/planning/tour', `/api/sheets/${id}`, '/api/events', `/api/events/${id}`, '/api/ops/events', '/api/ops/departures', '/api/ops/material', '/api/assignments/events', `/api/assignments/events/${id}`, `/api/reports/event/${id}`]) expect((await as('cuisinier', 'GET', p)).status, p).toBe(403)
    const mine = (await as('cuisinier', 'GET', '/api/notifications')).body.items as any[]
    for (const n of mine) expect(n.eventId ?? null).toBeNull()
  })
})

describe('Suivi, départs et matériel (6.5, 6.8)', () => {
  const ops = ['admin_ceo', 'responsable_evenementiel', 'responsable_cuisine', 'rh_logistique']
  it('chaque écran est ouvert aux bons rôles, sans aucun montant', async () => {
    await onlyFor(['admin_ceo', 'responsable_evenementiel'], '/api/ops/events')
    await onlyFor(ops, '/api/ops/departures')
    await onlyFor(['admin_ceo', 'rh_logistique'], '/api/ops/material')
    for (const p of ['/api/ops/events', '/api/ops/departures', '/api/ops/material']) expect((await as('admin_ceo', 'GET', p)).raw, p).not.toMatch(MONEY)
  })
  it('le responsable événementiel n’accède ni aux dossiers, ni aux prix, ni aux factures', async () => {
    for (const p of ['/api/events', '/api/pricing', '/api/invoices/to-invoice', '/api/assignments/events', '/api/clients']) expect((await as('responsable_evenementiel', 'GET', p)).status, p).toBe(403)
    expect((await as('responsable_evenementiel', 'GET', '/api/products')).raw).not.toMatch(MONEY)
  })
  it('chaque équipe coche sa liste ; une case vaut pour sa quantité ; un départ incomplet avertit sans interdire', async () => {
    const id = todayEvent(60)
    const read = async () => (await as('rh_logistique', 'GET', '/api/ops/departures')).body.departures.find((d: any) => d.id === id)
    const list = (d: any, name: string) => d.checklists.find((c: any) => c.id === name)
    const chairs = async () => list(await read(), 'materiel').items.find((i: any) => i.label === 'Chaises')
    const check = (role: string, name: string, key: string, checked = true) => as(role, 'POST', `/api/ops/events/${id}/checklists/${name}`, { key, checked })
    const key = (await chairs()).key
    for (const [role, name, status] of [['responsable_cuisine', 'materiel', 403], ['rh_logistique', 'cuisine', 403], ['responsable_evenementiel', 'materiel', 403], ['commercial', 'materiel', 403], ['employe_terrain', 'materiel', 403], ['rh_logistique', 'autre', 404]] as const) expect((await check(role, name, key)).status, `${role} ${name}`).toBe(status)
    expect((await check('rh_logistique', 'materiel', key)).status).toBe(200)
    expect((await chairs()).checked).toBe(true)
    const dish = list(await read(), 'cuisine').items[0].key
    expect((await check('responsable_evenementiel', 'cuisine', dish)).status).toBe(200) // il peut aussi vérifier la cuisine
    expect((await check('responsable_cuisine', 'cuisine', dish, false)).status).toBe(200)
    await as('admin_ceo', 'POST', `/api/events/${id}/modify`, { items: [{ itemId: item('Chaises'), quantity: (await chairs()).quantity + 2 }] })
    expect((await chairs()).checked).toBe(false) // la commande a changé : à revérifier

    expect((await as('serveur', 'POST', `/api/ops/events/${id}/depart`, {})).status).toBe(403)
    const warned = await as('employe_terrain', 'POST', `/api/ops/events/${id}/depart`, {})
    expect(warned.status).toBe(409)
    expect(warned.body.warning).toContain('Liste incomplète')
    expect((await as('employe_terrain', 'POST', `/api/ops/events/${id}/depart`, { confirm: true })).status).toBe(200)
    expect(await read()).toMatchObject({ departedAt: expect.any(String), departureNote: expect.stringContaining('Liste incomplète') })
    expect(notifs('admin_ceo', id).some((n) => n.title.startsWith('Départ avec une liste incomplète'))).toBe(true)
    expect((await check('rh_logistique', 'materiel', key)).status).toBe(409)
    expect((await as('employe_terrain', 'POST', `/api/ops/events/${id}/depart`, { confirm: true })).status).toBe(409)
  })
})

describe('Tournée du chauffeur (6.6)', () => {
  it('livraisons dans l’ordre : quoi, où, contact ; ni couverts, ni montant ; un mariage est une livraison', async () => {
    const r = await as('employe_terrain', 'GET', '/api/planning/tour')
    expect(r.status).toBe(200)
    expect(r.raw).not.toMatch(MONEY)
    expect(r.raw).not.toMatch(/guest|couvert|personnes|mariage/i)
    const times = r.body.stops.map((s: any) => s.arrival)
    expect(times).toEqual([...times].sort())
    expect(r.body.stops).toHaveLength(3)
    for (const s of r.body.stops) {
      expect(s).toMatchObject({ title: expect.stringMatching(/^Livraison chez /), location: expect.any(String), contact: expect.any(String), dishes: expect.any(Array), material: expect.any(Array) })
      expect(s.departure < s.arrival).toBe(true)
    }
    for (const role of ['admin_ceo', 'serveur', 'maitre_hotel', 'cuisinier']) expect((await as(role, 'GET', '/api/planning/tour')).status, role).toBe(403)
  })
})

describe('Modification de commande (6.3) : seules les équipes concernées sont prévenues', () => {
  it('matériel : la logistique, pas la cuisine', async () => {
    const id = await createOrderedEvent(t, today(23), { guests: 30 })
    for (const quantity of [50, 60]) expect((await as('commercial', 'POST', `/api/events/${id}/modify`, { items: [{ itemId: item('Chaises'), quantity }] })).status).toBe(200)
    expect(notifs('rh_logistique', id).at(-1)!.body).toBe('Chaises : 50 → 60')
    expect(notifs('responsable_cuisine', id)).toHaveLength(0)
  })
  it('un téléphone : ni les RH, ni la cuisine', async () => {
    const id = await createOrderedEvent(t, today(24), { guests: 30 })
    await as('commercial', 'POST', `/api/events/${id}/modify`, { fields: { onsiteContact: 'Mme Dupont — 0470 55 88 88' } })
    expect([...notifs('rh_logistique', id), ...notifs('responsable_cuisine', id)]).toHaveLength(0)
  })
  it('besoins en ressources modifiables, et couverts : les plats suivent, les RH ne sont prévenues que si le besoin change', async () => {
    const id = await createOrderedEvent(t, today(26), { guests: 26, withNeeds: true })
    await as('commercial', 'POST', `/api/events/${id}/modify`, { fields: { guestCount: 30 } })
    expect((await as('commercial', 'GET', `/api/events/${id}/lines`)).body[0].quantity).toBe(30)
    expect(notifs('rh_logistique', id)).toHaveLength(0)
    await as('commercial', 'POST', `/api/events/${id}/modify`, { needs: { serveur: 4 } })
    expect(notifs('rh_logistique', id)[0].body).toContain('Besoin en serveurs : 2 → 4')
    expect((await as('commercial', 'GET', `/api/events/${id}/needs`)).body.needs.serveur).toBe(4)
  })
  it('un chauffeur n’apprend jamais le nombre de couverts', async () => {
    const id = await createOrderedEvent(t, today(27), { guests: 30 })
    await as('rh_logistique', 'POST', `/api/assignments/events/${id}`, { userId: uid('employe_terrain', 'chauffeur') })
    await as('commercial', 'POST', `/api/events/${id}/modify`, { fields: { guestCount: 45, startTime: '11:00' } })
    expect(notifs('employe_terrain', id, 'chauffeur').map((n) => n.body)).toEqual(['Heure de début : 12:00 → 11:00'])
  })
})

describe('Tunnel de vente, dérogation et origine du client (6.3, 6.7)', () => {
  async function quote(price: number) {
    const client = (t.db.prepare('SELECT id FROM clients LIMIT 1').get() as { id: string }).id
    const e = (await as('commercial', 'POST', '/api/events', { clientId: client, eventDate: today(30), startTime: '12:00', endTime: '16:00', location: 'Rue Test 9', guestCount: 20, serviceType: 'buffet_froid' })).body
    await as('commercial', 'POST', `/api/events/${e.id}/status`, { status: 'devis' })
    await as('commercial', 'PUT', `/api/events/${e.id}/needs`, { needs: { serveur: 0, chauffeur: 0, vehicule: 0 } })
    const p = (await as('commercial', 'GET', '/api/products')).body.find((x: any) => x.name === 'Buffet froid classique')
    const line = (await as('commercial', 'POST', `/api/events/${e.id}/lines`, { productId: p.id, quantity: 20, unitPrice: price })).body
    return { id: e.id as string, line: line.id as string }
  }
  it('envoyé avec une date de relance, puis refusé avec un motif : le dossier est clos et s’archive', async () => {
    const { id } = await quote(24)
    const track = (body: object, role = 'commercial') => as(role, 'POST', `/api/events/${id}/tracking`, body)
    expect((await track({ status: 'envoye' })).status).toBe(422)
    expect((await track({ status: 'envoye', followUpOn: today() })).body.quote.state).toBe('a_relancer')
    expect((await track({ status: 'envoye', followUpOn: today(5) })).body.quote.state).toBe('envoye')
    expect((await track({ status: 'refuse' })).status).toBe(422)
    expect((await as('commercial', 'POST', `/api/events/${id}/archive`, { archived: true })).status).toBe(409)
    expect((await track({ status: 'refuse', reason: 'Trop cher' })).body).toMatchObject({ status: 'refuse', quote: { state: 'refuse' } })
    expect((await as('commercial', 'POST', `/api/events/${id}/validate`, {})).status).toBe(409)
    expect((await as('commercial', 'POST', `/api/events/${id}/archive`, { archived: true })).body.archived).toBe(true)
    expect((await track({ status: 'envoye' }, 'responsable_evenementiel')).status).toBe(403)
  })
  it('une relance se note avec la réponse du client et la date suivante', async () => {
    const { id } = await quote(24)
    const add = (body: object, role = 'commercial') => as(role, 'POST', `/api/events/${id}/follow-ups`, body)
    expect((await add({ note: 'Rappeler' })).status).toBe(422)
    expect((await add({ note: 'Hésite sur la date', nextOn: today(3) })).body).toMatchObject({ followUpOn: today(3), followUpDue: false })
    expect((await as('commercial', 'GET', `/api/events/${id}/follow-ups`)).body[0]).toMatchObject({ note: 'Hésite sur la date', nextOn: today(3), by: 'Sophie Renard' })
    expect((await add({ note: 'x', nextOn: today(3) }, 'rh_logistique')).status).toBe(403)
  })
  it('dérogation : demande avec motif et client, décision du CEO seul, réponse au commercial', async () => {
    const { id, line } = await quote(15)
    expect((await as('commercial', 'POST', `/api/events/lines/${line}/override-request`, { kind: 'cadeau', reason: 'Dix ans de fidélité' })).status).toBe(201)
    const asked = (await as('admin_ceo', 'GET', '/api/overrides')).body.find((o: any) => o.eventId === id)
    expect(asked).toMatchObject({ price: 15, quantity: 20, reason: 'Dix ans de fidélité', customer: expect.any(String), requestedBy: 'Sophie Renard' })
    expect((await as('admin_ceo', 'POST', `/api/overrides/${asked.id}/refuse`, {})).status).toBe(422)
    expect((await as('admin_ceo', 'POST', `/api/overrides/${asked.id}/accept`, {})).status).toBe(200)
    expect((await as('admin_ceo', 'POST', `/api/overrides/${asked.id}/accept`, {})).status).toBe(404)
    expect(notifs('commercial', id).some((n) => n.title.startsWith('Dérogation accordée'))).toBe(true)
    expect((await as('commercial', 'POST', `/api/events/${id}/validate`, {})).status).toBe(200)
  })
  it('origine du client enregistrée, et statistiques sans montant', async () => {
    const c = await as('commercial', 'POST', '/api/clients', { lastName: 'Canal', firstName: 'Test', email: 'canal@example.com', source: 'instagram' })
    expect(c.body.source).toBe('instagram')
    const stats = await as('commercial', 'GET', '/api/clients/sources')
    expect(stats.status).toBe(200)
    expect(stats.raw).not.toMatch(MONEY)
    expect((await as('responsable_evenementiel', 'GET', '/api/clients/sources')).status).toBe(403)
  })
})
