// V2 (retours du 6 novembre et du 4 décembre) : droits de chaque nouvelle route, absence de tout montant pour les rôles non
// autorisés, délégation, petites modifications, propositions, cuisine, contrôles, suivi du devis, vente à perte.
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
  cookies.cuisinier = await t.loginAs(t.emailOf('employe_terrain', 'cuisinier'))
  cookies.serveur = await t.loginAs(t.emailOf('employe_terrain', 'serveur'))
})
afterAll(() => t.close())

const as = (role: string, method: string, path: string, body?: unknown) => t.call(method, path, body, cookies[role])
const uid = (role: string, sub?: string) => (t.db.prepare('SELECT id FROM users WHERE email = ?').get(t.emailOf(role, sub)) as { id: string }).id
const today = (n = 0) => addDays(todayIso(), n)
const item = (name: string) => (t.db.prepare('SELECT id FROM critical_items WHERE name = ?').get(name) as { id: string }).id
const todayEvent = (guests: number) => (t.db.prepare('SELECT id FROM events WHERE event_date = ? AND guest_count = ?').get(todayIso(), guests) as { id: string }).id
const notifs = (role: string, eventId: string, sub?: string) => t.db.prepare("SELECT title, body FROM notifications WHERE user_id = ? AND event_id = ? AND kind <> 'affectation'").all(uid(role, sub), eventId) as { title: string; body: string }[]

describe('Chiffre d’affaires, marge et réglages : CEO seulement', () => {
  it.each(ALL_ROLES.filter(([r]) => r !== 'admin_ceo'))('%s : 403, aucun montant', async (role) => {
    const id = todayEvent(60)
    for (const path of ['/api/revenue', '/api/settings', `/api/events/${id}/margin`]) {
      const r = await as(role, 'GET', path)
      expect(r.status, path).toBe(403)
      expect(r.raw).not.toMatch(/amount|\d+[.,]\d{2}/)
    }
    expect((await as(role, 'PUT', '/api/settings', { modification_deadline_days: 1 })).status).toBe(403)
  })
  it('sans connexion : 401', async () => {
    for (const p of ['/api/revenue', '/api/settings', '/api/kitchen/today', '/api/ops/events', '/api/planning/tour']) expect((await t.call('GET', p)).status, p).toBe(401)
  })
  it('le CEO voit le chiffre d’affaires par jour, sur 28 jours, avec des montants réels', async () => {
    const r = (await as('admin_ceo', 'GET', '/api/revenue')).body
    expect(r.days).toHaveLength(28)
    const d = r.days.find((x: any) => x.date === todayIso())
    const expected = t.db.prepare("SELECT SUM(l.quantity * p.unit_price_cents) / 100.0 AS n FROM events e JOIN quote_lines l ON l.event_id = e.id JOIN quote_line_prices p ON p.quote_line_id = l.id WHERE e.event_date = ? AND e.status IN ('commande','en_cours','cloture')").get(todayIso()) as { n: number }
    expect(d.amount).toBeCloseTo(expected.n, 2)
    expect(d.events).toBe(3)
  })
  it('le coût de revient n’apparaît dans aucune réponse du commercial ni de la cuisine', async () => {
    const id = (t.db.prepare("SELECT id FROM events WHERE status = 'devis' LIMIT 1").get() as { id: string }).id
    for (const [role, path] of [['commercial', `/api/events/${id}`], ['commercial', `/api/events/${id}/lines`], ['commercial', `/api/events/${id}/checks`], ['commercial', '/api/products'], ['responsable_cuisine', '/api/pricing']]) {
      expect((await as(role, 'GET', path)).raw, path).not.toMatch(/cost|margin|marge|revient/i)
    }
  })
})

describe('Réglages et délégation (6.4)', () => {
  it('refuse une valeur hors bornes ; enregistre les autres', async () => {
    expect((await as('admin_ceo', 'PUT', '/api/settings', { small_material_max: -1 })).status).toBe(422)
    expect((await as('admin_ceo', 'PUT', '/api/settings', { change_approver_role: 'facturation' })).status).toBe(422)
    expect((await as('admin_ceo', 'PUT', '/api/settings', { small_material_max: 20 })).body.small_material_max).toBe(20)
    await as('admin_ceo', 'PUT', '/api/settings', { small_material_max: 15 })
  })
  it('le responsable événementiel lit les demandes sans aucun prix, et ne décide que s’il a la délégation', async () => {
    const id = await createOrderedEvent(t, today(3), { guests: 30 })
    const product = (await as('commercial', 'GET', '/api/products')).body.find((p: any) => p.name === 'Boissons softs et eaux')
    const { requestId } = (await as('commercial', 'POST', `/api/events/${id}/modify`, { lines: [{ op: 'add', productId: product.id, quantity: 30, unitPrice: 3.5 }] })).body
    const list = await as('responsable_evenementiel', 'GET', '/api/changes')
    expect(list.status).toBe(200)
    expect(list.raw).not.toMatch(MONEY)
    expect(list.body.find((c: any) => c.id === requestId)).toMatchObject({ canDecide: false, lines: ['Ajout : Boissons softs et eaux × 30'] })
    expect((await as('responsable_evenementiel', 'POST', `/api/changes/${requestId}/accept`, {})).status).toBe(403)
    await as('admin_ceo', 'PUT', '/api/settings', { change_approver_role: 'responsable_evenementiel' })
    expect((await as('responsable_evenementiel', 'POST', `/api/changes/${requestId}/accept`, {})).status).toBe(200)
    // Un prix sous le minimum reste réservé au CEO, même avec la délégation.
    const low = (await as('commercial', 'POST', `/api/events/${id}/modify`, { lines: [{ op: 'add', productId: product.id, quantity: 1, unitPrice: 1 }] })).body.requestId
    expect((await as('responsable_evenementiel', 'POST', `/api/changes/${low}/accept`, {})).status).toBe(403)
    await as('admin_ceo', 'PUT', '/api/settings', { change_approver_role: null })
  })
})

describe('Modification de commande (6.4)', () => {
  it('petite modification à J-2 : appliquée tout de suite ; au-dessus du seuil : demande d’accord', async () => {
    const id = await createOrderedEvent(t, today(2), { guests: 30 })
    expect((await as('commercial', 'POST', `/api/events/${id}/modify`, { items: [{ itemId: item('Chaises'), add: 15 }] })).status).toBe(200)
    expect((await as('commercial', 'POST', `/api/events/${id}/modify`, { items: [{ itemId: item('Chaises'), add: 16 }] })).status).toBe(202)
    expect((await as('commercial', 'POST', `/api/events/${id}/modify`, { fields: { onsiteContact: 'M. Neuf — 0470 55 77 77' } })).status).toBe(200)
  })
  it('hors du délai, plus de 15 chaises s’appliquent mais le CEO est alerté', async () => {
    const id = await createOrderedEvent(t, today(22), { guests: 30 })
    expect((await as('commercial', 'POST', `/api/events/${id}/modify`, { items: [{ itemId: item('Chaises'), add: 20 }] })).status).toBe(200)
    expect(notifs('admin_ceo', id).some((n) => n.title.startsWith('Modification importante'))).toBe(true)
  })
  it('message explicite pour la logistique et le chauffeur ; la cuisine n’est pas dérangée pour des chaises', async () => {
    const id = await createOrderedEvent(t, today(23), { guests: 30 })
    await as('rh_logistique', 'POST', `/api/assignments/events/${id}`, { userId: uid('employe_terrain', 'chauffeur') })
    await as('commercial', 'POST', `/api/events/${id}/modify`, { items: [{ itemId: item('Chaises'), add: 50 }] })
    await as('commercial', 'POST', `/api/events/${id}/modify`, { items: [{ itemId: item('Chaises'), add: 10 }] })
    for (const [r, s] of [['rh_logistique', undefined], ['employe_terrain', 'chauffeur']] as const) expect(notifs(r, id, s).at(-1)!.body).toBe('10 chaises en plus : charger 60 et non 50')
    expect(notifs('responsable_cuisine', id)).toHaveLength(0)
  })
  it('changer un téléphone ne relance ni les RH, ni la cuisine, ni aucune validation', async () => {
    const id = await createOrderedEvent(t, today(24), { guests: 30 })
    await as('rh_logistique', 'POST', `/api/ops/events/${id}/proposals/rh`, { needs: { serveur: 2, cuisinier: 1, chauffeur: 1 } })
    await as('commercial', 'POST', `/api/events/${id}/modify`, { fields: { onsiteContact: 'Mme Dupont — 0470 55 88 88' } })
    expect(notifs('rh_logistique', id)).toHaveLength(0)
    expect(notifs('responsable_cuisine', id)).toHaveLength(0)
    expect((await as('rh_logistique', 'GET', `/api/ops/events/${id}`)).body.proposals.rh.status).toBe('validee')
  })
  it('des couverts en plus : les plats suivent, les RH ne sont prévenues que si le besoin change', async () => {
    const id = await createOrderedEvent(t, today(26), { guests: 26, withNeeds: true })
    await as('commercial', 'PUT', `/api/events/${id}/needs`, { needs: { serveur: 2, cuisinier: 1, chauffeur: 1, vehicule: 1 } })
    await as('commercial', 'POST', `/api/events/${id}/modify`, { fields: { guestCount: 30 } })
    expect((await as('commercial', 'GET', `/api/events/${id}/lines`)).body[0].quantity).toBe(30)
    expect(notifs('rh_logistique', id)).toHaveLength(0)
    await as('commercial', 'POST', `/api/events/${id}/modify`, { fields: { guestCount: 60 } })
    expect(notifs('rh_logistique', id)[0].body).toContain('Besoin en serveurs : 2 → 3')
  })
  it('note libre : seule la personne désignée la marque « lue »', async () => {
    const id = await createOrderedEvent(t, today(2), { guests: 30 })
    expect((await as('commercial', 'POST', `/api/events/${id}/modify`, { note: { text: 'Prévoir un fauteuil', readerId: uid('employe_terrain', 'serveur') } })).status).toBe(422)
    expect((await as('commercial', 'POST', `/api/events/${id}/modify`, { note: { text: 'Prévoir un fauteuil', readerId: uid('responsable_evenementiel') } })).status).toBe(200)
    const note = (await as('responsable_evenementiel', 'GET', `/api/ops/events/${id}`)).body.notes[0]
    expect(note).toMatchObject({ text: 'Prévoir un fauteuil', readAt: null, mine: true })
    expect((await as('admin_ceo', 'POST', `/api/ops/notes/${note.id}/read`)).status).toBe(404)
    expect((await as('responsable_evenementiel', 'POST', `/api/ops/notes/${note.id}/read`)).status).toBe(200)
    expect((await as('commercial', 'GET', `/api/ops/events/${id}`)).body.notes[0].readAt).toBeTruthy()
  })
})

describe('Suivi des événements et propositions (6.3, 6.5)', () => {
  it('le suivi est ouvert au CEO, aux responsables événementiel et cuisine, sans aucun montant', async () => {
    for (const [role] of ALL_ROLES) {
      const r = await as(role, 'GET', '/api/ops/events')
      const ok = ['admin_ceo', 'responsable_evenementiel', 'responsable_cuisine'].includes(role)
      expect(r.status, role).toBe(ok ? 200 : 403)
      if (ok) { expect(r.body.length).toBeGreaterThan(5); expect(r.raw).not.toMatch(MONEY) }
    }
  })
  it('le responsable événementiel n’accède ni aux dossiers, ni aux prix, ni aux factures', async () => {
    for (const p of ['/api/events', '/api/pricing', '/api/invoices/to-invoice', '/api/dashboard', '/api/assignments/events', '/api/reports']) expect((await as('responsable_evenementiel', 'GET', p)).status, p).toBe(403)
    expect((await as('responsable_evenementiel', 'GET', '/api/products')).raw).not.toMatch(MONEY)
  })
  it('chaque équipe valide la sienne ; une modification ne fait revalider que l’équipe touchée', async () => {
    const id = await createOrderedEvent(t, today(27), { guests: 30, withNeeds: true })
    const needs = { serveur: 4, cuisinier: 1, chauffeur: 1 }
    expect((await as('responsable_cuisine', 'POST', `/api/ops/events/${id}/proposals/rh`, { needs })).status).toBe(403)
    expect((await as('commercial', 'POST', `/api/ops/events/${id}/proposals/rh`, { needs })).status).toBe(403)
    expect((await as('rh_logistique', 'POST', `/api/ops/events/${id}/proposals/rh`, { needs })).body.proposals.rh).toMatchObject({ status: 'validee', needs })
    expect((await as('responsable_cuisine', 'POST', `/api/ops/events/${id}/proposals/cuisine`, { readyTime: '10:15' })).body.proposals.cuisine).toMatchObject({ status: 'validee', readyTime: '10:15' })
    expect((await as('responsable_evenementiel', 'POST', `/api/ops/events/${id}/proposals/logistique`, { vehicule: 1, items: [{ itemId: item('Chaises'), quantity: 30 }] })).status).toBe(200)
    await as('commercial', 'POST', `/api/events/${id}/modify`, { items: [{ itemId: item('Parasols'), add: 4 }] })
    const p = (await as('responsable_evenementiel', 'GET', `/api/ops/events/${id}`))
    expect(p.raw).not.toMatch(MONEY)
    expect([p.body.proposals.rh.status, p.body.proposals.cuisine.status, p.body.proposals.logistique.status]).toEqual(['validee', 'validee', 'a_revalider'])
  })
  it('le terrain ne lit que ses événements, sans propositions ni notes', async () => {
    const mine = await as('employe_terrain', 'GET', `/api/ops/events/${todayEvent(60)}`)
    expect(mine.status).toBe(200)
    expect(mine.body).toMatchObject({ proposals: null, notes: [] })
    const other = await createOrderedEvent(t, today(28))
    expect((await as('employe_terrain', 'GET', `/api/ops/events/${other}`)).status).toBe(403)
  })
})

describe('Cuisine (6.2) : production du jour', () => {
  it('ouverte à la cuisine, au CEO, au responsable événementiel et aux cuisiniers seulement ; aucun prix, aucun nom de dossier par plat', async () => {
    for (const role of ['admin_ceo', 'responsable_cuisine', 'responsable_evenementiel', 'cuisinier']) {
      const r = await as(role, 'GET', '/api/kitchen/today')
      expect(r.status, role).toBe(200)
      expect(r.raw).not.toMatch(MONEY)
    }
    for (const role of ['commercial', 'rh_logistique', 'maitre_hotel', 'employe_terrain', 'serveur', 'facturation']) expect((await as(role, 'GET', '/api/kitchen/today')).status, role).toBe(403)
  })
  it('regroupe par plat ; « C’est fait » puis « Annuler » ; le responsable événementiel suit sans produire', async () => {
    const dishes = (await as('cuisinier', 'GET', '/api/kitchen/today')).body.dishes as any[]
    const gratin = dishes.find((d) => d.name === 'Gratin dauphinois')
    expect(gratin).toMatchObject({ total: 260, done: 250, remaining: 10, status: 'a_completer' })
    expect(gratin.slots).toHaveLength(2)
    expect((await as('responsable_evenementiel', 'POST', `/api/kitchen/dishes/${gratin.productId}`, { done: true })).status).toBe(403)
    const after = (await as('cuisinier', 'POST', `/api/kitchen/dishes/${gratin.productId}`, { done: true })).body
    expect(after.dishes.find((d: any) => d.productId === gratin.productId)).toMatchObject({ status: 'fait' })
    const undo = (await as('cuisinier', 'POST', `/api/kitchen/dishes/${gratin.productId}`, { done: false })).body
    expect(undo.dishes.find((d: any) => d.productId === gratin.productId).status).toBe('a_faire')
  })
  it('une modification du jour s’affiche jusqu’à ce qu’elle soit vue', async () => {
    const id = todayEvent(60)
    const start = (await as('cuisinier', 'GET', '/api/kitchen/today')).body.alerts.length
    expect((await as('admin_ceo', 'POST', `/api/events/${id}/modify`, { fields: { guestCount: 64 } })).status).toBe(200)
    const alerts = (await as('cuisinier', 'GET', '/api/kitchen/today')).body.alerts
    expect(alerts).toHaveLength(start + 1)
    expect(alerts.at(-1).lines.join(' ')).toContain('60 → 64')
    for (const a of alerts) await as('cuisinier', 'POST', `/api/kitchen/alerts/${a.id}/seen`)
    expect((await as('cuisinier', 'GET', '/api/kitchen/today')).body.alerts).toHaveLength(0)
  })
})

describe('Tournée du chauffeur (5)', () => {
  it('ordre horaire, adresse, contact et matériel ; chauffeur seulement ; aucun montant', async () => {
    const r = await as('employe_terrain', 'GET', '/api/planning/tour')
    expect(r.status).toBe(200)
    expect(r.raw).not.toMatch(MONEY)
    const times = r.body.stops.map((s: any) => s.startTime)
    expect(times).toEqual([...times].sort())
    expect(r.body.stops).toHaveLength(3)
    expect(r.body.stops[2].changes).toContain('10 chaises en plus : charger 60 et non 50')
    for (const s of r.body.stops) expect(s).toMatchObject({ location: expect.any(String), contact: expect.any(String), items: expect.any(Array) })
    for (const role of ['admin_ceo', 'serveur', 'maitre_hotel']) expect((await as(role, 'GET', '/api/planning/tour')).status, role).toBe(403)
  })
})

describe('Contrôles avant départ (6.7)', () => {
  it('une ligne cochée vaut pour sa quantité ; seule l’équipe concernée coche ; une liste incomplète avertit', async () => {
    const id = todayEvent(64)
    const read = async () => (await as('employe_terrain', 'GET', `/api/ops/events/${id}`)).body
    const start = await read()
    expect(start.warning).toContain('incomplets')
    const chairs = start.checklists[0].items.find((i: any) => i.label === 'Chaises')
    expect((await as('serveur', 'POST', `/api/ops/events/${id}/checklists/logistique`, { key: chairs.key, checked: true })).status).toBe(403)
    expect((await as('employe_terrain', 'POST', `/api/ops/events/${id}/checklists/cuisine`, { key: 'x', checked: true })).status).toBe(403)
    expect((await as('employe_terrain', 'POST', `/api/ops/events/${id}/checklists/logistique`, { key: chairs.key, checked: true })).body.checklists[0].items.find((i: any) => i.label === 'Chaises').checked).toBe(true)
    await as('admin_ceo', 'POST', `/api/events/${id}/modify`, { items: [{ itemId: item('Chaises'), add: 2 }] })
    expect((await read()).checklists[0].items.find((i: any) => i.label === 'Chaises').checked).toBe(false)
  })
})

describe('Devis : suivi, ligne offerte et vente à perte (6.6)', () => {
  async function quote(price: number) {
    const client = (t.db.prepare('SELECT id FROM clients LIMIT 1').get() as { id: string }).id
    const e = (await as('commercial', 'POST', '/api/events', { clientId: client, eventDate: today(30), startTime: '12:00', endTime: '16:00', location: 'Rue Test 9', guestCount: 20, serviceType: 'buffet_froid' })).body
    await as('commercial', 'POST', `/api/events/${e.id}/status`, { status: 'devis' })
    await as('commercial', 'PUT', `/api/events/${e.id}/needs`, { needs: { serveur: 0, cuisinier: 0, chauffeur: 0, vehicule: 0 } })
    await add(e.id, 'Buffet froid classique', price)
    return e.id as string
  }
  const add = async (id: string, name: string, unitPrice: number) => {
    const p = (await as('commercial', 'GET', '/api/products')).body.find((x: any) => x.name === name)
    return (await as('commercial', 'POST', `/api/events/${id}/lines`, { productId: p.id, quantity: 20, unitPrice })).body
  }
  it('envoyé avec une date de relance, puis refusé : le dossier est clos', async () => {
    const id = await quote(24)
    expect((await as('commercial', 'POST', `/api/events/${id}/tracking`, { status: 'envoye' })).status).toBe(422)
    expect((await as('commercial', 'POST', `/api/events/${id}/tracking`, { status: 'envoye', followUpOn: today() })).body.quote.state).toBe('a_relancer')
    expect((await as('commercial', 'POST', `/api/events/${id}/tracking`, { status: 'envoye', followUpOn: today(5) })).body.quote.state).toBe('envoye')
    expect((await as('commercial', 'POST', `/api/events/${id}/tracking`, { status: 'refuse' })).status).toBe(422)
    expect((await as('commercial', 'POST', `/api/events/${id}/tracking`, { status: 'refuse', reason: 'Trop cher' })).body).toMatchObject({ status: 'refuse', quote: { state: 'refuse' } })
    expect((await as('commercial', 'POST', `/api/events/${id}/validate`, {})).status).toBe(409)
    expect((await as('commercial', 'POST', `/api/events/${id}/archive`, { archived: true })).body.archived).toBe(true)
    expect((await as('responsable_evenementiel', 'POST', `/api/events/${id}/tracking`, { status: 'envoye' })).status).toBe(403)
  })
  it('seul un dossier terminé s’archive', async () => {
    expect((await as('commercial', 'POST', `/api/events/${await quote(24)}/archive`, { archived: true })).status).toBe(409)
  })
  it('un dessert offert demande l’accord du CEO, puis passe car le reste du devis le compense', async () => {
    const id = await quote(24)
    const line = await add(id, 'Tarte aux fruits de saison', 0)
    expect(line.priceStatus).toBe('below_min')
    expect((await as('commercial', 'POST', `/api/events/${id}/validate`, {})).status).toBe(422)
    expect((await as('commercial', 'POST', `/api/events/lines/${line.id}/override`, { reason: 'non' })).status).toBe(403)
    expect((await as('admin_ceo', 'POST', `/api/events/lines/${line.id}/override`, { reason: 'Geste commercial' })).status).toBe(200)
    const m = (await as('admin_ceo', 'GET', `/api/events/${id}/margin`)).body
    expect(m).toMatchObject({ total: 480, soldAtLoss: false })
    expect(m.offeredCost).toBeGreaterThan(0)
    expect((await as('commercial', 'POST', `/api/events/${id}/validate`, {})).status).toBe(200)
  })
  it('la vente à perte sur l’ensemble du devis est bloquée, même pour le CEO et même avec dérogation', async () => {
    const id = await quote(5)
    const line = (await as('admin_ceo', 'GET', `/api/events/${id}/lines`)).body[0]
    await as('admin_ceo', 'POST', `/api/events/lines/${line.id}/override`, { reason: 'Essai' })
    const ceo = await as('admin_ceo', 'POST', `/api/events/${id}/validate`, { forceFeasibility: true, justification: 'Essai' })
    expect(ceo.status).toBe(422)
    expect(ceo.body.blockers.map((b: any) => b.check)).toEqual(['vente_a_perte'])
    expect(ceo.raw).toContain('Coût de revient')
    const c = await as('commercial', 'GET', `/api/events/${id}/checks`)
    expect(c.body.blockers[0]).toMatchObject({ check: 'vente_a_perte', details: [] }) // bloqué, sans révéler le coût
  })
})
