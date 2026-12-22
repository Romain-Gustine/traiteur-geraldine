// US7 : affectations uniques, conflits non cachés, forçage par le CEO, couverture, planning de la semaine.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { eventInterval, intervalsOverlap } from '../src/domain/dates.ts'
import { ALL_ROLES, startTestApi, type TestApi } from './testkit.ts'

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

describe('US7 : seed cohérent', () => {
  it('aucune personne ni aucun véhicule affecté deux fois sur des créneaux qui chevauchent, ni pendant une absence validée', () => {
    const rows = t.db.prepare(`SELECT a.user_id, a.vehicle_id, e.id AS event_id, e.event_date, e.start_time, e.end_time FROM assignments a JOIN events e ON e.id = a.event_id`).all() as { user_id: string | null; vehicle_id: string | null; event_id: string; event_date: string; start_time: string; end_time: string }[]
    expect(rows.length).toBeGreaterThan(60)
    for (let i = 0; i < rows.length; i++) {
      for (let j = i + 1; j < rows.length; j++) {
        const a = rows[i]; const b = rows[j]
        if (a.event_id === b.event_id) continue
        const same = (a.user_id && a.user_id === b.user_id) || (a.vehicle_id && a.vehicle_id === b.vehicle_id)
        if (same) expect(intervalsOverlap(eventInterval(a.event_date, a.start_time, a.end_time), eventInterval(b.event_date, b.start_time, b.end_time))).toBe(false)
      }
    }
    const absent = t.db.prepare(`SELECT COUNT(*) AS n FROM assignments a JOIN events e ON e.id = a.event_id JOIN absences ab ON ab.user_id = a.user_id
      WHERE ab.status = 'validee' AND ab.type <> 'disponibilite' AND e.event_date BETWEEN ab.start_date AND ab.end_date`).get() as { n: number }
    expect(absent.n).toBe(0)
  })
})

describe('US7 : consultation (rh_logistique et admin_ceo)', () => {
  it('liste les dossiers à pourvoir avec la couverture du besoin', async () => {
    const r = await t.call('GET', '/api/assignments/events', undefined, rh)
    expect(r.status).toBe(200)
    expect(r.body.length).toBeGreaterThan(8)
    const some = r.body.find((e: any) => !e.complete)
    expect(some.coverage.map((c: any) => c.kind)).toEqual(['serveur', 'chauffeur', 'vehicule'])
    expect(r.body.some((e: any) => e.complete)).toBe(true)
  })

  it('aucune donnée financière dans les réponses', async () => {
    const id = (t.db.prepare("SELECT id FROM events WHERE status = 'commande' LIMIT 1").get() as { id: string }).id
    for (const path of ['/api/assignments/events', `/api/assignments/events/${id}`, '/api/assignments/week']) {
      const r = await t.call('GET', path, undefined, rh)
      expect(r.raw, path).not.toMatch(/price|Price|prix|montant|€|unit_price/)
    }
  })

  it('détail : personnel éligible avec ses conflits visibles, absences validées de la date', async () => {
    const abs = t.db.prepare(`SELECT e.id AS event_id, a.user_id FROM events e JOIN absences a ON e.event_date BETWEEN a.start_date AND a.end_date
      WHERE e.status = 'commande' AND a.status = 'validee' AND a.type = 'conge' LIMIT 1`).get() as { event_id: string; user_id: string }
    const d = (await t.call('GET', `/api/assignments/events/${abs.event_id}`, undefined, rh)).body
    expect(d.absences.some((a: any) => a.userId === abs.user_id)).toBe(true)
    const person = d.candidates.find((c: any) => c.id === abs.user_id)
    expect(person.conflicts.some((c: any) => c.kind === 'absence')).toBe(true)
    expect(d.candidates.every((c: any) => (c.role === 'employe_terrain' && c.fieldSubtype !== 'cuisinier') || c.role === 'maitre_hotel')).toBe(true)
    expect(d.vehicles).toHaveLength(4)
  })
})

describe('US7 : affecter, conflits et forçage', () => {
  // Dossier Commandé sans personne affectée sur une date libre : créé par l'API.
  async function freshOrdered(date: string, start = '12:00', end = '16:00') {
    const commercial = await t.loginAs(t.emailOf('commercial'))
    const client = t.db.prepare('SELECT id FROM clients LIMIT 1').get() as { id: string }
    const e = (await t.call('POST', '/api/events', { clientId: client.id, eventDate: date, startTime: start, endTime: end, location: 'Rue Test 9', guestCount: 20, serviceType: 'buffet_froid' }, commercial)).body
    await t.call('POST', `/api/events/${e.id}/status`, { status: 'devis' }, commercial)
    const p = (await t.call('GET', '/api/products', undefined, commercial)).body.find((x: any) => x.name === 'Buffet froid classique')
    await t.call('POST', `/api/events/${e.id}/lines`, { productId: p.id, quantity: 20, unitPrice: 24 }, commercial)
    expect((await t.call('POST', `/api/events/${e.id}/validate`, {}, commercial)).status).toBe(200)
    return e.id as string
  }

  it('affecte une personne : stockée une seule fois, visible dans le détail et la couverture ; double affectation refusée', async () => {
    const ev = await freshOrdered('2027-10-04')
    const hugo = userId(t.emailOf('employe_terrain', 'serveur'))
    const r = await t.call('POST', `/api/assignments/events/${ev}`, { userId: hugo }, rh)
    expect(r.status).toBe(201)
    const d = (await t.call('GET', `/api/assignments/events/${ev}`, undefined, rh)).body
    expect(d.assigned).toEqual([expect.objectContaining({ userId: hugo, role: 'serveur', name: 'Hugo Claes' })])
    expect(d.coverage.find((c: any) => c.kind === 'serveur')).toMatchObject({ assigned: 1, required: 1, complete: true })
    expect((await t.call('POST', `/api/assignments/events/${ev}`, { userId: hugo }, rh)).status).toBe(409)
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM assignments WHERE event_id = ? AND user_id = ?').get(ev, hugo)).toEqual({ n: 1 })
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND kind = 'affectation'").get(hugo)).toMatchObject({ n: 1 })
  })

  it('un chauffeur est affecté comme chauffeur ; un flexi-job doit préciser son poste', async () => {
    const ev = await freshOrdered('2027-10-05')
    expect((await t.call('POST', `/api/assignments/events/${ev}`, { userId: userId(t.emailOf('employe_terrain', 'chauffeur')) }, rh)).status).toBe(201)
    const flexi = userId(t.emailOf('employe_terrain', 'flexi_job'))
    expect((await t.call('POST', `/api/assignments/events/${ev}`, { userId: flexi }, rh)).status).toBe(422)
    // pas de disponibilité validée à cette date : conflit signalé
    const c = await t.call('POST', `/api/assignments/events/${ev}`, { userId: flexi, roleOnEvent: 'serveur' }, rh)
    expect(c.status).toBe(409)
    expect(c.body.conflicts[0].kind).toBe('non_disponible')
  })

  it('conflit : même personne sur un créneau qui chevauche → 409 avec le motif ; sans chevauchement → accepté', async () => {
    const a = await freshOrdered('2027-10-06', '12:00', '16:00')
    const b = await freshOrdered('2027-10-06', '15:00', '18:00')
    const c = await freshOrdered('2027-10-06', '19:00', '22:00')
    const luc = userId(t.emailOf('employe_terrain', 'chauffeur'))
    expect((await t.call('POST', `/api/assignments/events/${a}`, { userId: luc }, rh)).status).toBe(201)
    const conflict = await t.call('POST', `/api/assignments/events/${b}`, { userId: luc }, rh)
    expect(conflict.status).toBe(409)
    expect(conflict.body.conflicts[0]).toMatchObject({ kind: 'deja_affecte' })
    expect(conflict.body.error).toContain('Déjà pris')
    expect((await t.call('POST', `/api/assignments/events/${c}`, { userId: luc }, rh)).status).toBe(201)
    // véhicule : idem
    const v = (t.db.prepare('SELECT id FROM vehicles LIMIT 1').get() as { id: string }).id
    expect((await t.call('POST', `/api/assignments/events/${a}`, { vehicleId: v }, rh)).status).toBe(201)
    expect((await t.call('POST', `/api/assignments/events/${b}`, { vehicleId: v }, rh)).status).toBe(409)
  })

  it('le RH ne peut pas forcer (403) ; l’admin force avec un motif tracé', async () => {
    const a = await freshOrdered('2027-10-07', '12:00', '16:00')
    const b = await freshOrdered('2027-10-07', '14:00', '18:00')
    const serveur = userId('serveur2@demo.example.com')
    await t.call('POST', `/api/assignments/events/${a}`, { userId: serveur }, rh)
    const asRh = await t.call('POST', `/api/assignments/events/${b}`, { userId: serveur, forceReason: 'Je force' }, rh)
    expect(asRh.status).toBe(403)
    const asAdmin = await t.call('POST', `/api/assignments/events/${b}`, { userId: serveur, forceReason: 'Remplacement urgent, accord du client' }, admin)
    expect(asAdmin.status).toBe(201)
    const row = t.db.prepare('SELECT forced_reason FROM assignments WHERE event_id = ? AND user_id = ?').get(b, serveur) as { forced_reason: string }
    expect(row.forced_reason).toContain('Remplacement urgent')
    const history = (await t.call('GET', `/api/events/${b}/history`, undefined, admin)).body as any[]
    expect(history.some((h) => h.field === 'affectation' && h.newValue.includes('FORCÉ') && h.changedBy === 'Marc Lambert')).toBe(true)
  })

  it('une absence validée bloque l’affectation ; une absence seulement demandée ne bloque pas', async () => {
    const ev = await freshOrdered('2027-10-08')
    const serveur = userId('serveur2@demo.example.com')
    const ins = (status: string) => t.db.prepare("INSERT INTO absences (id, user_id, start_date, end_date, type, status, created_at) VALUES (?,?,?,?,?,?,?)").run(crypto.randomUUID(), serveur, '2027-10-08', '2027-10-08', 'conge', status, new Date().toISOString())
    ins('demandee')
    const d1 = (await t.call('GET', `/api/assignments/events/${ev}`, undefined, rh)).body
    expect(d1.candidates.find((c: any) => c.id === serveur).conflicts).toEqual([])
    ins('validee')
    const blocked = await t.call('POST', `/api/assignments/events/${ev}`, { userId: serveur }, rh)
    expect(blocked.status).toBe(409)
    expect(blocked.body.conflicts[0].kind).toBe('absence')
    // 6.2 : aucun forçage, même par le CEO avec un motif.
    const ceo = await t.call('POST', `/api/assignments/events/${ev}`, { userId: serveur, forceReason: 'J’insiste' }, admin)
    expect(ceo.status).toBe(409)
    expect(ceo.body.firm).toBe(true)
    expect((await t.call('POST', '/api/assignments/shifts', { userId: serveur, day: '2027-10-08', start: '08:00', end: '16:00', place: 'depot' }, admin)).status).toBe(409)
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM assignments WHERE event_id = ? AND user_id = ?').get(ev, serveur)).toEqual({ n: 0 })
  })

  it('6.1 : un cuisinier ne se rattache à aucun événement, même par le CEO ; il se planifie en cuisine', async () => {
    const ev = await freshOrdered('2027-10-11')
    const cook = userId(t.emailOf('employe_terrain', 'cuisinier'))
    for (const body of [{ userId: cook }, { userId: cook, roleOnEvent: 'cuisinier' }, { userId: cook, roleOnEvent: 'serveur', forceReason: 'Renfort' }]) expect((await t.call('POST', `/api/assignments/events/${ev}`, body, admin)).status).toBe(422)
    expect(() => t.db.prepare("INSERT INTO assignments (id, event_id, user_id, role_on_event, created_by, created_at) VALUES ('x', ?, ?, 'cuisinier', ?, '2027-01-01')").run(ev, cook, cook)).toThrow() // la base le refuse aussi
    expect((await t.call('GET', `/api/assignments/events/${ev}`, undefined, rh)).body.candidates.some((c: any) => c.fieldSubtype === 'cuisinier')).toBe(false)
    const shift = (place: string, start = '07:00') => t.call('POST', '/api/assignments/shifts', { userId: cook, day: '2027-10-11', start, end: '15:00', place }, rh)
    expect((await shift('depot')).status).toBe(422)
    expect((await shift('cuisine', '7h')).status).toBe(422)
    expect((await shift('cuisine')).status).toBe(201)
    const me = (await t.call('GET', '/api/assignments/day?day=2027-10-11', undefined, rh)).body.people.find((p: any) => p.id === cook)
    expect(me).toMatchObject({ events: [], shift: { start: '07:00', end: '15:00', place: 'cuisine' } })
  })

  it('6.2 : un flexi-job « cuisinier » se planifie en cuisine un jour de disponibilité, pas sur un événement', async () => {
    const flexi = userId('flexi2@demo.example.com')
    const send = () => t.call('POST', '/api/assignments/shifts', { userId: flexi, day: '2027-10-12', start: '08:00', end: '16:00', place: 'cuisine' }, rh)
    expect((await send()).status).toBe(409) // pas de disponibilité validée
    t.db.prepare("INSERT INTO absences (id, user_id, start_date, end_date, type, status, created_at) VALUES (?,?,'2027-10-12','2027-10-12','disponibilite','validee','2027-01-01')").run(crypto.randomUUID(), flexi)
    expect((await send()).status).toBe(201)
    const ev = await freshOrdered('2027-10-12')
    expect((await t.call('POST', `/api/assignments/events/${ev}`, { userId: flexi, roleOnEvent: 'cuisinier' }, rh)).status).toBe(422)
    expect((await t.call('POST', `/api/assignments/events/${ev}`, { userId: flexi, roleOnEvent: 'maitre_hotel' }, rh)).status).toBe(422) // pas habitué à ce poste
    expect((await t.call('POST', `/api/assignments/events/${ev}`, { userId: flexi, roleOnEvent: 'serveur' }, rh)).status).toBe(409) // déjà pris en cuisine
  })

  it('6.2 : les RH encodent les heures d’une personne affectée ; elle les voit dans son planning', async () => {
    const ev = await freshOrdered('2027-10-13')
    const hugo = userId(t.emailOf('employe_terrain', 'serveur'))
    const { id } = (await t.call('POST', `/api/assignments/events/${ev}`, { userId: hugo }, rh)).body
    expect((await t.call('PUT', `/api/assignments/hours/${id}`, { start: '10:30', end: '10:30' }, rh)).status).toBe(422)
    expect((await t.call('PUT', `/api/assignments/hours/${id}`, { start: '10:30', end: '17:15' }, rh)).status).toBe(200)
    expect((await t.call('GET', '/api/assignments/day?day=2027-10-13', undefined, rh)).body.people.find((p: any) => p.id === hugo).events[0]).toMatchObject({ start: '10:30', end: '17:15', encoded: true })
  })

  it('retirer une affectation ; un dossier au statut Devis n’est pas affectable', async () => {
    const ev = await freshOrdered('2027-10-09')
    const id = (await t.call('POST', `/api/assignments/events/${ev}`, { userId: userId('serveur3@demo.example.com') }, rh)).body.id
    expect((await t.call('DELETE', `/api/assignments/${id}`, undefined, rh)).status).toBe(200)
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM assignments WHERE id = ?').get(id)).toEqual({ n: 0 })
    const devis = (t.db.prepare("SELECT id FROM events WHERE status = 'devis' LIMIT 1").get() as { id: string }).id
    expect((await t.call('POST', `/api/assignments/events/${devis}`, { userId: userId('serveur3@demo.example.com') }, rh)).status).toBe(404)
  })

  it('planning de la semaine : qui est affecté où, jour par jour', async () => {
    const r = await t.call('GET', '/api/assignments/week', undefined, rh)
    expect(r.status).toBe(200)
    expect(r.body.days).toHaveLength(7)
    const events = r.body.days.flatMap((d: any) => d.events)
    for (const e of events) expect(e.coverage).toHaveLength(3)
    const busy = t.db.prepare("SELECT MIN(event_date) AS d FROM events WHERE status = 'commande'").get() as { d: string }
    const week = (await t.call('GET', `/api/assignments/week?start=${busy.d}`, undefined, rh)).body
    const planned = week.days.flatMap((d: any) => d.events).filter((e: any) => e.people.length > 0)
    expect(planned.length).toBeGreaterThan(0)
    expect(planned[0].people[0]).toEqual({ name: expect.any(String), role: expect.any(String) })
  })
})

describe('US7 : droits d’accès', () => {
  it.each(ALL_ROLES.filter(([role]) => role !== 'admin_ceo' && role !== 'rh_logistique'))('%s : 403 sur toutes les routes d’affectation', async (role, sub) => {
    const cookie = await t.loginAs(t.emailOf(role, sub))
    const id = (t.db.prepare("SELECT id FROM events WHERE status = 'commande' LIMIT 1").get() as { id: string }).id
    for (const [method, path, body] of [
      ['GET', '/api/assignments/events', undefined],
      ['GET', `/api/assignments/events/${id}`, undefined],
      ['POST', `/api/assignments/events/${id}`, { userId: 'x' }],
      ['DELETE', '/api/assignments/x', undefined],
      ['GET', '/api/assignments/week', undefined],
      ['GET', '/api/assignments/day', undefined],
      ['PUT', '/api/assignments/hours/x', { start: '08:00', end: '10:00' }],
      ['POST', '/api/assignments/shifts', {}],
      ['DELETE', '/api/assignments/shifts/x', undefined],
    ] as const) {
      const r = await t.call(method, path, body, cookie)
      expect(r.status, `${method} ${path}`).toBe(403)
    }
  })
  it('sans connexion : 401', async () => {
    expect((await t.call('GET', '/api/assignments/events')).status).toBe(401)
  })
})
