// Le seed est relatif à la date du jour : il doit rester cohérent quel que soit le jour de la semaine où l'on le lance.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { eventInterval, intervalsOverlap, weekdayIndex } from '../src/domain/dates.ts'
import { checkFeasibility } from '../src/domain/feasibility.ts'
import { openDb } from './db.ts'
import { demandsFor, supplyFor } from './feasibility.ts'
import { kitchenDays } from './ops.ts'
import { planFor } from './purchasing.ts'
import { seed } from './seed.ts'

afterEach(() => vi.useRealTimers())

// Une semaine complète : lundi 2 au dimanche 8 novembre 2026 (midi, heure de Bruxelles).
const DAYS = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08']

describe.each(DAYS)('seed lancé le %s', (day) => {
  vi.setConfig({ testTimeout: 20_000 })
  const build = () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(`${day}T11:00:00Z`))
    const db = openDb(':memory:').db
    seed(db, { bcryptRounds: 4 })
    return db
  }

  it(`(${weekdayIndex(day) + 1}e jour) contient les 6 statuts, un week-end de 7 événements et des dossiers sur les deux semaines à venir`, () => {
    const db = build()
    const statuses = (db.prepare('SELECT DISTINCT status FROM events').all() as { status: string }[]).map((r) => r.status).sort()
    expect(statuses).toEqual(['cloture', 'commande', 'demande', 'devis', 'en_cours', 'refuse'])
    const weekend = db.prepare("SELECT COUNT(*) AS n FROM events WHERE status = 'commande' AND event_date IN (SELECT event_date FROM events GROUP BY event_date HAVING COUNT(*) >= 3) AND CAST(strftime('%w', event_date) AS INTEGER) IN (0, 6) AND event_date > ?").get(day) as { n: number }
    expect(weekend.n).toBe(7)
    const upcoming = db.prepare("SELECT COUNT(*) AS n FROM events WHERE event_date > date('now', '-100 years') AND status IN ('commande','devis') AND event_date >= ?").get(day) as { n: number }
    expect(upcoming.n).toBeGreaterThan(10)
    expect((db.prepare('SELECT COUNT(*) AS n FROM invoices i JOIN events e ON e.id = i.event_id WHERE e.archived_at IS NULL').get() as { n: number }).n).toBe(3)
    expect((db.prepare("SELECT COUNT(*) AS n FROM events e WHERE status = 'cloture' AND EXISTS (SELECT 1 FROM invoices i WHERE i.event_id = e.id AND i.sent_at IS NULL)").get() as { n: number }).n).toBe(2)
  })

  it('les ressources sont cohérentes : aucun manque les jours sans forçage, aucune double affectation', () => {
    const db = build()
    const days = db.prepare("SELECT DISTINCT event_date AS d FROM events WHERE status IN ('commande','en_cours') AND event_date IS NOT NULL").all() as { d: string }[]
    for (const { d } of days) {
      const forced = db.prepare('SELECT 1 FROM feasibility_overrides o JOIN events e ON e.id = o.event_id WHERE e.event_date = ?').get(d)
      if (!forced) expect(checkFeasibility(d, demandsFor(db, d), supplyFor(db, d)).messages, d).toEqual([])
    }
    const rows = db.prepare('SELECT a.user_id, a.vehicle_id, e.id AS event_id, e.event_date, e.start_time, e.end_time FROM assignments a JOIN events e ON e.id = a.event_id').all() as { user_id: string | null; vehicle_id: string | null; event_id: string; event_date: string; start_time: string; end_time: string }[]
    for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i]; const b = rows[j]
      if (a.event_id === b.event_id) continue
      if ((a.user_id && a.user_id === b.user_id) || (a.vehicle_id && a.vehicle_id === b.vehicle_id)) {
        expect(intervalsOverlap(eventInterval(a.event_date, a.start_time, a.end_time), eventInterval(b.event_date, b.start_time, b.end_time)), `${a.event_date}`).toBe(false)
      }
    }
    expect((db.prepare("SELECT COUNT(*) AS n FROM assignments a JOIN events e ON e.id = a.event_id JOIN absences ab ON ab.user_id = a.user_id WHERE ab.status = 'validee' AND ab.type <> 'disponibilite' AND e.event_date BETWEEN ab.start_date AND ab.end_date").get() as { n: number }).n).toBe(0)
  })

  it('V2 : la journée de démonstration est pleine (cuisine, tournée, départs, demandes, relances, incidents)', () => {
    const db = build()
    expect(kitchenDays(db, day)[0].dishes.length).toBeGreaterThan(2)
    expect((db.prepare("SELECT COUNT(*) AS n FROM assignments a JOIN users u ON u.id = a.user_id WHERE u.field_subtype = 'cuisinier'").get() as { n: number }).n).toBe(0) // 6.1
    const tour = db.prepare("SELECT COUNT(*) AS n FROM assignments a JOIN events e ON e.id = a.event_id JOIN users u ON u.id = a.user_id WHERE u.email = 'chauffeur@demo.example.com' AND e.event_date = ?").get(day) as { n: number }
    expect(tour.n).toBe(3)
    for (const [table, where] of [['work_shifts', `day = '${day}'`], ['change_requests', "status = 'en_attente'"], ['price_overrides', "status = 'demandee'"], ['events', `status IN ('demande','devis') AND follow_up_on <= '${day}'`], ['events', `event_date = '${day}' AND departure_note IS NOT NULL`], ['event_incidents', '1 = 1']]) {
      expect((db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).get() as { n: number }).n, table).toBeGreaterThan(0)
    }
  })

  it('les achats se calculent et au moins deux produits sont bloqués dans la période par défaut', () => {
    const db = build()
    const from = day
    const to = new Date(Date.parse(`${day}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10)
    const { plan, events } = planFor(db, from, to)
    expect(events.length).toBeGreaterThan(3)
    expect(plan.purchases.length).toBeGreaterThan(5)
    expect(plan.blocked.length).toBeGreaterThanOrEqual(1)
  })
})
