// US4A : faisabilité à la validation, besoins, forçage par le CEO. Droits d'accès par rôle.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { checkFeasibility } from '../src/domain/feasibility.ts'
import { demandsFor, supplyFor } from './feasibility.ts'
import { ALL_ROLES, startTestApi, type TestApi } from './testkit.ts'

let t: TestApi
let commercial: string
let admin: string
beforeAll(async () => {
  t = await startTestApi()
  commercial = await t.loginAs(t.emailOf('commercial'))
  admin = await t.loginAs(t.emailOf('admin_ceo'))
})
afterAll(() => t.close())

// Dossier au statut Devis, prêt à être validé (horaires, ligne conforme), pour une date et un nombre de personnes.
async function devis(date: string, guests: number) {
  const client = t.db.prepare('SELECT id FROM clients LIMIT 1').get() as { id: string }
  const e = (await t.call('POST', '/api/events', { clientId: client.id, eventDate: date, startTime: '12:00', endTime: '16:00', location: 'Rue Test 1', guestCount: guests, serviceType: 'buffet_froid' }, commercial)).body
  await t.call('POST', `/api/events/${e.id}/status`, { status: 'devis' }, commercial)
  const product = (await t.call('GET', '/api/products', undefined, commercial)).body.find((p: any) => p.name === 'Buffet froid classique')
  await t.call('POST', `/api/events/${e.id}/lines`, { productId: product.id, quantity: guests, unitPrice: 24 }, commercial)
  return e.id as string
}

describe('US4A : seed cohérent', () => {
  it('les jours sans forçage, aucun manque de ressources pour les dossiers Commandé ou En cours', () => {
    const days = t.db.prepare("SELECT DISTINCT event_date AS d FROM events WHERE status IN ('commande','en_cours') AND event_date IS NOT NULL").all() as { d: string }[]
    expect(days.length).toBeGreaterThanOrEqual(8)
    for (const { d } of days) {
      const forced = t.db.prepare("SELECT 1 FROM feasibility_overrides o JOIN events e ON e.id = o.event_id WHERE e.event_date = ?").get(d)
      const report = checkFeasibility(d, demandsFor(t.db, d), supplyFor(t.db, d))
      if (!forced) expect(report.messages, d).toEqual([])
    }
  })
  it('contient 4 véhicules, au plus 10 articles critiques, des absences validées et un forçage tracé', () => {
    expect((t.db.prepare('SELECT COUNT(*) AS n FROM vehicles').get() as { n: number }).n).toBe(4)
    expect((t.db.prepare('SELECT COUNT(*) AS n FROM critical_items').get() as { n: number }).n).toBeLessThanOrEqual(10)
    expect((t.db.prepare("SELECT COUNT(*) AS n FROM absences WHERE status = 'validee'").get() as { n: number }).n).toBeGreaterThan(3)
    expect((t.db.prepare('SELECT COUNT(*) AS n FROM feasibility_overrides').get() as { n: number }).n).toBeGreaterThan(0)
  })
})

describe('US4A : validation avec contrôle de faisabilité', () => {
  it('tout est disponible : passage automatique à Commandé', async () => {
    const id = await devis('2027-02-10', 40)
    const r = await t.call('POST', `/api/events/${id}/validate`, {}, commercial)
    expect(r.status).toBe(200)
    expect(r.body.status).toBe('commande')
  })

  it('ressource manquante : le dossier reste en Devis avec un motif précis', async () => {
    const id = await devis('2027-03-10', 1000)
    const preview = await t.call('GET', `/api/events/${id}/feasibility`, undefined, commercial)
    expect(preview.body.level).toBe('rouge')
    const r = await t.call('POST', `/api/events/${id}/validate`, {}, commercial)
    expect(r.status).toBe(422)
    expect(r.body.onlyFeasibility).toBe(true)
    const b = r.body.blockers.find((x: any) => x.check === 'faisabilite')
    expect(b.details.join(' ')).toMatch(/Il manque \d+ serveurs le 10\/03 : 12 disponibles, 40 requis/)
    expect((await t.call('GET', `/api/events/${id}`, undefined, commercial)).body.status).toBe('devis')
  })

  it('cumule les autres dossiers Commandé le même jour', async () => {
    const a = await devis('2027-04-10', 200) // 8 serveurs
    expect((await t.call('POST', `/api/events/${a}/validate`, {}, commercial)).status).toBe(200)
    const b = await devis('2027-04-10', 125) // 5 serveurs, total 13 > 12 (aucun flexi déclaré)
    const r = await t.call('POST', `/api/events/${b}/validate`, {}, commercial)
    expect(r.status).toBe(422)
    expect(JSON.stringify(r.body)).toContain('Il manque 1 serveur le 10/04 : 12 disponibles, 13 requis')
  })

  it('une absence validée est déduite ; une absence seulement demandée ne bloque rien', async () => {
    const serveurs = t.db.prepare("SELECT id FROM users WHERE field_subtype = 'serveur'").all() as { id: string }[]
    const ins = (userId: string, status: string) => t.db.prepare("INSERT INTO absences (id, user_id, start_date, end_date, type, status, created_at) VALUES (?,?,?,?,?,?,?)").run(crypto.randomUUID(), userId, '2027-05-10', '2027-05-10', 'conge', status, new Date().toISOString())
    ins(serveurs[5].id, 'demandee')
    expect(supplyFor(t.db, '2027-05-10').staff.serveur).toBe(12)
    ins(serveurs[6].id, 'validee')
    expect(supplyFor(t.db, '2027-05-10').staff.serveur).toBe(11)
  })

  it('un flexi-job n’est compté en renfort que s’il a déclaré une disponibilité validée', () => {
    expect(supplyFor(t.db, '2027-06-10').flexi).toBe(0)
    expect(supplyFor(t.db, addDaysIso(3)).flexi).toBeGreaterThan(0)
  })
})

const addDaysIso = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)

describe('US4A : forçage par le CEO', () => {
  async function blocked() {
    const id = await devis('2027-07-10', 1000)
    expect((await t.call('POST', `/api/events/${id}/validate`, {}, commercial)).status).toBe(422)
    return id
  }
  it('le commercial ne peut pas forcer (403)', async () => {
    const id = await blocked()
    const r = await t.call('POST', `/api/events/${id}/validate`, { forceFeasibility: true, justification: 'Je force' }, commercial)
    expect(r.status).toBe(403)
    expect((await t.call('GET', `/api/events/${id}`, undefined, commercial)).body.status).toBe('devis')
  })
  it('l’admin doit justifier (422), puis le forçage passe et est tracé (qui, quand, motif, manques)', async () => {
    const id = await blocked()
    expect((await t.call('POST', `/api/events/${id}/validate`, { forceFeasibility: true, justification: '  ' }, admin)).status).toBe(422)
    const r = await t.call('POST', `/api/events/${id}/validate`, { forceFeasibility: true, justification: 'Client stratégique, renforts externes prévus' }, admin)
    expect(r.status).toBe(200)
    expect(r.body.status).toBe('commande')
    const row = t.db.prepare('SELECT * FROM feasibility_overrides WHERE event_id = ?').get(id) as any
    expect(row.justification).toContain('Client stratégique')
    expect(row.approved_by).toBeTruthy()
    expect(row.at).toBeTruthy()
    expect(JSON.parse(row.shortages).join(' ')).toContain('Il manque')
    const h = (await t.call('GET', `/api/events/${id}/history`, undefined, admin)).body as any[]
    expect(h.some((x) => x.field === 'forcage_faisabilite' && x.changedBy === 'Marc Lambert')).toBe(true)
  })
  it('le forçage ne lève jamais un prix sous le minimum ni des horaires manquants', async () => {
    const client = t.db.prepare('SELECT id FROM clients LIMIT 1').get() as { id: string }
    const e = (await t.call('POST', '/api/events', { clientId: client.id, eventDate: '2027-08-10', location: 'Rue Test 2', guestCount: 1000, serviceType: 'buffet_froid' }, commercial)).body
    await t.call('POST', `/api/events/${e.id}/status`, { status: 'devis' }, commercial)
    const product = (await t.call('GET', '/api/products', undefined, commercial)).body.find((p: any) => p.name === 'Buffet froid classique')
    await t.call('POST', `/api/events/${e.id}/lines`, { productId: product.id, quantity: 1000, unitPrice: 10 }, commercial) // minimum 19,50 €
    const r = await t.call('POST', `/api/events/${e.id}/validate`, { forceFeasibility: true, justification: 'Je force tout' }, admin)
    expect(r.status).toBe(422)
    expect(r.body.blockers.map((b: any) => b.check).sort()).toEqual(['horaires', 'prix_minimum', 'vente_a_perte'])
  })
})

describe('US4A : besoins du dossier (modifiables par le commercial)', () => {
  it('propose la règle par défaut, puis enregistre les besoins et les articles critiques', async () => {
    const id = await devis('2027-09-10', 100)
    const n = (await t.call('GET', `/api/events/${id}/needs`, undefined, commercial)).body
    expect(n.stored).toBe(false)
    expect(n.needs).toEqual({ serveur: 4, cuisinier: 3, chauffeur: 1, vehicule: 1 })
    const chaises = n.items.find((i: any) => i.name === 'Chaises')
    const r = await t.call('PUT', `/api/events/${id}/needs`, { needs: { serveur: 6, cuisinier: 3, chauffeur: 1, vehicule: 1 }, items: [{ itemId: chaises.id, quantity: 100 }] }, commercial)
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ stored: true, customized: true, needs: { serveur: 6 } })
    expect(r.body.items.find((i: any) => i.name === 'Chaises').quantity).toBe(100)
    const h = (await t.call('GET', `/api/events/${id}/history`, undefined, commercial)).body as any[]
    expect(h.some((x) => x.field === 'besoin_serveur' && x.oldValue === '4' && x.newValue === '6')).toBe(true)
  })
  it('refuse des besoins invalides (422)', async () => {
    const id = await devis('2027-09-11', 50)
    expect((await t.call('PUT', `/api/events/${id}/needs`, { needs: { serveur: -1, cuisinier: 1, chauffeur: 1, vehicule: 1 } }, commercial)).status).toBe(422)
  })
})

describe('US4A : droits d’accès aux routes de besoins et de faisabilité', () => {
  it.each(ALL_ROLES.filter(([role]) => role !== 'admin_ceo' && role !== 'commercial'))('%s : 403 sur besoins, faisabilité et validation', async (role, sub) => {
    const cookie = await t.loginAs(t.emailOf(role, sub))
    const id = (t.db.prepare("SELECT id FROM events WHERE status = 'devis' LIMIT 1").get() as { id: string }).id
    for (const [method, path, body] of [
      ['GET', `/api/events/${id}/needs`, undefined],
      ['PUT', `/api/events/${id}/needs`, { needs: { serveur: 1, cuisinier: 1, chauffeur: 1, vehicule: 1 } }],
      ['GET', `/api/events/${id}/feasibility`, undefined],
      ['POST', `/api/events/${id}/validate`, { forceFeasibility: true, justification: 'x' }],
    ] as const) {
      const r = await t.call(method, path, body, cookie)
      expect(r.status, `${method} ${path}`).toBe(403)
    }
  })
  it('sans connexion : 401', async () => {
    expect((await t.call('GET', '/api/events/x/feasibility')).status).toBe(401)
  })
})
