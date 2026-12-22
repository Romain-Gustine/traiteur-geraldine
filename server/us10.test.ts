// US10 : tableau de bord de la semaine (admin_ceo), indicateurs personnel / véhicules / stock, KPI.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addDays, mondayOf, weekdayIndex } from '../src/domain/dates.ts'
import { todayIso } from '../src/domain/format.ts'
import { ALL_ROLES, startTestApi, type TestApi } from './testkit.ts'

let t: TestApi
let admin: string
beforeAll(async () => {
  t = await startTestApi()
  admin = await t.loginAs(t.emailOf('admin_ceo'))
})
afterAll(() => t.close())

const week = async (start?: string) => (await t.call('GET', `/api/dashboard${start ? `?week=${start}` : ''}`, undefined, admin)).body
const allEvents = (w: any) => w.days.flatMap((d: any) => d.events) as any[]

describe('US10 : semaine du lundi au dimanche', () => {
  it('par défaut la semaine courante, avec navigation précédente / suivante', async () => {
    const w = await week()
    expect(w.weekStart).toBe(mondayOf(todayIso()))
    expect(weekdayIndex(w.weekStart)).toBe(0)
    expect(w.weekEnd).toBe(addDays(w.weekStart, 6))
    expect(w.days).toHaveLength(7)
    expect(w.previousWeek).toBe(addDays(w.weekStart, -7))
    expect(w.nextWeek).toBe(addDays(w.weekStart, 7))
    const next = await week(w.nextWeek)
    expect(next.weekStart).toBe(w.nextWeek)
  })

  it('chaque événement porte date, lieu, client, statut et trois indicateurs avec libellé', async () => {
    const w1 = allEvents(await week())
    const w2 = allEvents(await week(addDays(mondayOf(todayIso()), 7)))
    const events = [...w1, ...w2]
    expect(events.length).toBeGreaterThan(8)
    for (const e of events) {
      expect(e).toMatchObject({ id: expect.any(String), reference: expect.stringMatching(/^EV-/), eventDate: expect.any(String), location: expect.any(String), status: expect.any(String) })
      for (const k of ['personnel', 'vehicules', 'stock'] as const) expect(e.indicators[k], `${e.reference} ${k}`).toMatchObject({ level: expect.any(String), text: expect.any(String) })
      for (const k of ['personnel', 'vehicules', 'stock'] as const) {
        if (['orange', 'rouge', 'a_completer'].includes(e.indicators[k].level)) expect(e.indicators[k].reason, `${e.reference} ${k}`).toBeTruthy() // raison en clair
        if (e.indicators[k].level === 'vert') expect(e.indicators[k].reason).toBeNull()
      }
    }
  })
})

describe('US10 : week-end chargé de démonstration', () => {
  it('contient 7 événements sur le week-end, avec des événements complets et incomplets, et un manque de stock', async () => {
    const sat = (t.db.prepare("SELECT event_date AS d FROM events WHERE reference IN (SELECT reference FROM events) AND event_date IN (SELECT event_date FROM events GROUP BY event_date HAVING COUNT(*) >= 4 AND status IN ('commande')) LIMIT 1").get() as { d: string } | undefined)
      ?? (t.db.prepare("SELECT event_date AS d FROM events WHERE status = 'commande' GROUP BY event_date ORDER BY COUNT(*) DESC LIMIT 1").get() as { d: string })
    const w = await week(sat.d)
    const weekend = allEvents(w).filter((e) => weekdayIndex(e.eventDate) >= 5 && ['commande', 'en_cours'].includes(e.status))
    expect(weekend.length).toBe(7)
    expect(weekend.some((e) => e.indicators.personnel.level === 'vert')).toBe(true)
    expect(weekend.some((e) => e.indicators.personnel.level !== 'vert')).toBe(true)
    const stock = weekend.filter((e) => e.indicators.stock.level === 'rouge')
    expect(stock.length).toBeGreaterThan(0)
    expect(stock[0].indicators.stock.reason).toContain('Chafing dishes')
  })

  it('sur les deux semaines à venir, toutes les couleurs sont représentées (vert, orange ou rouge, et « à compléter »)', async () => {
    const mon = mondayOf(todayIso())
    const levels = new Set<string>()
    for (const start of [mon, addDays(mon, 7), addDays(mon, 14)]) for (const e of allEvents(await week(start))) for (const k of ['personnel', 'vehicules', 'stock'] as const) levels.add(e.indicators[k].level)
    expect(levels.has('vert')).toBe(true)
    expect(levels.has('a_completer')).toBe(true)
    expect(levels.has('orange') || levels.has('rouge')).toBe(true)
  })

  it('applique la règle de délai : incomplet à J-1 ou le jour J est rouge, entre J-2 et J-3 orange, au-delà « à compléter »', async () => {
    const mon = mondayOf(todayIso())
    for (const start of [mon, addDays(mon, 7)]) {
      for (const e of allEvents(await week(start))) {
        if (!['commande', 'en_cours'].includes(e.status)) continue
        const days = Math.round((Date.parse(e.eventDate) - Date.parse(todayIso())) / 86_400_000)
        const p = e.indicators.personnel.level
        if (p === 'vert') continue
        const expected = days > 3 ? 'a_completer' : days >= 2 ? 'orange' : 'rouge'
        expect(p, `${e.reference} à J-${days}`).toBe(expected)
      }
    }
  })
})

describe('US10 : indicateurs en tête (KPI)', () => {
  it('compte les événements, les couverts et les files d’attente', async () => {
    const w = await week()
    const events = allEvents(w)
    expect(w.kpis.events).toBe(events.length)
    expect(w.kpis.guests).toBe(events.reduce((s: number, e: any) => s + (e.guestCount ?? 0), 0))
    expect(w.kpis.quotesPending).toBe((t.db.prepare("SELECT COUNT(*) AS n FROM events WHERE status = 'devis'").get() as { n: number }).n)
    expect(w.kpis.overridesPending).toBe((t.db.prepare("SELECT COUNT(*) AS n FROM price_overrides WHERE status = 'demandee'").get() as { n: number }).n)
    expect(w.kpis.overridesPending).toBeGreaterThan(0)
    expect(w.kpis).toHaveProperty('changesPending')
    expect(w.kpis).toHaveProperty('toInvoice')
    if (w.kpis.staffedPct !== null) expect(w.kpis.staffedPct).toBeGreaterThanOrEqual(0)
  })
  it('les demandes de modification en attente sont comptées', async () => {
    const before = (await week()).kpis.changesPending
    t.db.prepare("INSERT INTO change_requests (id, event_id, requested_by, requested_at, payload, summary) VALUES ('c1', (SELECT id FROM events WHERE status = 'commande' LIMIT 1), (SELECT id FROM users LIMIT 1), '2026-01-01T00:00:00Z', '{}', '[]')").run()
    expect((await week()).kpis.changesPending).toBe(before + 1)
  })
})

describe('6.4 : les chiffres d’abord, pour le CEO seul', () => {
  it('chiffre d’affaires de chaque jour et total de la semaine', async () => {
    const { revenue } = await week()
    expect(revenue.days).toHaveLength(7)
    expect(revenue.total).toBeCloseTo(revenue.days.reduce((s: number, d: any) => s + d.amount, 0), 2)
    expect(revenue.today).toBe(revenue.days.find((d: any) => d.date === todayIso()).amount)
    expect(revenue.today).toBeGreaterThan(0)
  })
  it.each(ALL_ROLES.filter(([role]) => role !== 'admin_ceo'))('%s : 403', async (role, sub) => {
    const cookie = await t.loginAs(t.emailOf(role, sub))
    const r = await t.call('GET', '/api/dashboard', undefined, cookie)
    expect(r.status).toBe(403)
    expect(r.raw).not.toMatch(/EV-\d{4}-/)
  })
  it('sans connexion : 401', async () => {
    expect((await t.call('GET', '/api/dashboard')).status).toBe(401)
  })
})
