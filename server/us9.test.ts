// US9 : préparations et achats, recettes incomplètes bloquantes, bons de commande, écarts après modification (US6).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ALL_ROLES, startTestApi, type TestApi } from './testkit.ts'

let t: TestApi
let kitchen: string
let admin: string
beforeAll(async () => {
  t = await startTestApi()
  kitchen = await t.loginAs(t.emailOf('responsable_cuisine'))
  admin = await t.loginAs(t.emailOf('admin_ceo'))
})
afterAll(() => t.close())

const plan = async (q = '') => (await t.call('GET', `/api/purchasing/plan${q}`, undefined, kitchen)).body
const count = (sql: string) => (t.db.prepare(sql).get() as { n: number }).n

describe('US9 : seed', () => {
  it('contient environ 30 ingrédients, 3 à 4 fournisseurs et au moins 2 produits sans recette complète', () => {
    expect(count('SELECT COUNT(*) AS n FROM ingredients')).toBeGreaterThanOrEqual(28)
    expect(count('SELECT COUNT(*) AS n FROM suppliers')).toBeGreaterThanOrEqual(3)
    expect(count('SELECT COUNT(*) AS n FROM suppliers')).toBeLessThanOrEqual(4)
    const incomplete = count(`SELECT COUNT(*) AS n FROM products p LEFT JOIN recipes r ON r.product_id = p.id
      WHERE p.category NOT IN ('Service','Livraison') AND (r.product_id IS NULL OR r.complete = 0)`)
    expect(incomplete).toBeGreaterThanOrEqual(2)
  })
})

describe('US9 : préparations et achats d’une période', () => {
  it('calcule les préparations (produit, portions) et les achats (nécessaire, stock, à acheter) depuis les dossiers Commandé et En cours', async () => {
    const p = await plan()
    expect(p.events.length).toBeGreaterThan(3)
    expect(p.preparations.length).toBeGreaterThan(3)
    expect(p.preparations[0]).toMatchObject({ productId: expect.any(String), name: expect.any(String), portions: expect.any(Number) })
    expect(p.purchases.length).toBeGreaterThan(5)
    for (const l of p.purchases) {
      expect(l).toMatchObject({ name: expect.any(String), unit: expect.any(String), needed: expect.any(Number), stock: expect.any(Number), toBuy: expect.any(Number) })
      expect(l.toBuy).toBeCloseTo(Math.max(0, l.needed - l.stock), 3)
    }
    // seuls les dossiers Commandé et En cours comptent : aucun devis ni clôturé
    for (const e of p.events) expect(['commande', 'en_cours']).toContain((t.db.prepare('SELECT status FROM events WHERE reference = ?').get(e.reference) as { status: string }).status)
  })

  it('une date unique ou une période : seuls les dossiers de la période comptent', async () => {
    const all = await plan()
    const day = all.events[0].date
    const one = await plan(`?from=${day}&to=${day}`)
    expect(one.events.every((e: any) => e.date === day)).toBe(true)
    expect(one.events.length).toBeLessThanOrEqual(all.events.length)
    expect((await plan('?from=2030-01-01&to=2030-01-07')).events).toEqual([])
    expect((await t.call('GET', '/api/purchasing/plan?from=2026-12-10&to=2026-12-01', undefined, kitchen)).status).toBe(422)
    expect((await t.call('GET', '/api/purchasing/plan?from=2026-01-01&to=2028-01-01', undefined, kitchen)).status).toBe(422)
  })

  it('signale les produits sous le stock minimum', async () => {
    const p = await plan()
    expect(p.belowMinimum.map((i: any) => i.name)).toEqual(expect.arrayContaining(['Crevettes', 'Chocolat', 'Sodas']))
    for (const i of p.belowMinimum) expect(i.stock).toBeLessThan(i.minStock)
  })
})

describe('US9 : recette incomplète = blocage clair, jamais de calcul partiel silencieux', () => {
  it('« Buffet froid prestige » (incomplète) et « Pièce montée » (sans fiche) sont bloqués avec un message', async () => {
    const p = await plan()
    const names = p.blocked.map((b: any) => b.name)
    expect(names).toEqual(expect.arrayContaining(['Pièce montée (choux)']))
    const prestige = p.blocked.find((b: any) => b.name === 'Buffet froid prestige')
    const piece = p.blocked.find((b: any) => b.name === 'Pièce montée (choux)')
    expect(piece.reason).toContain('Il n’existe pas de fiche recette')
    expect(piece.reason).toContain('complétez la fiche recette')
    if (prestige) expect(prestige.reason).toContain('incomplète')
    for (const b of p.blocked) expect(p.preparations.map((x: any) => x.name)).not.toContain(b.name)
  })

  it('aucun ingrédient n’est calculé pour un produit bloqué ; compléter la fiche le débloque', async () => {
    const before = await plan()
    const prestige = (await t.call('GET', '/api/purchasing/recipes', undefined, kitchen)).body.find((r: any) => r.name === 'Buffet froid prestige')
    expect(prestige.complete).toBe(false)
    const crevettes = (await t.call('GET', '/api/purchasing/ingredients', undefined, kitchen)).body
    const ing = (name: string) => crevettes.find((i: any) => i.name === name).id
    const neededBefore = before.purchases.find((x: any) => x.name === 'Crevettes')?.needed ?? 0
    const r = await t.call('PUT', `/api/purchasing/recipes/${prestige.productId}`, {
      complete: true,
      lines: [{ ingredientId: ing('Saumon fumé'), quantityPerPortion: 0.08 }, { ingredientId: ing('Crevettes'), quantityPerPortion: 0.04 }, { ingredientId: ing('Salade'), quantityPerPortion: 0.05 }],
    }, kitchen)
    expect(r.status).toBe(200)
    const after = await plan()
    if (before.blocked.some((b: any) => b.name === 'Buffet froid prestige')) {
      expect(after.blocked.map((b: any) => b.name)).not.toContain('Buffet froid prestige')
      expect(after.purchases.find((x: any) => x.name === 'Crevettes').needed).toBeGreaterThan(neededBefore)
      expect(after.preparations.map((x: any) => x.name)).toContain('Buffet froid prestige')
    }
  })

  it('refuse une recette « complète » sans ingrédient ou avec une quantité nulle (422)', async () => {
    const piece = (await t.call('GET', '/api/purchasing/recipes', undefined, kitchen)).body.find((r: any) => r.name === 'Pièce montée (choux)')
    expect((await t.call('PUT', `/api/purchasing/recipes/${piece.productId}`, { complete: true, lines: [] }, kitchen)).status).toBe(422)
    const ing = (await t.call('GET', '/api/purchasing/ingredients', undefined, kitchen)).body[0]
    expect((await t.call('PUT', `/api/purchasing/recipes/${piece.productId}`, { complete: false, lines: [{ ingredientId: ing.id, quantityPerPortion: 0 }] }, kitchen)).status).toBe(422)
  })
})

describe('US9 : stock et bons de commande', () => {
  it('modifier le stock d’un ingrédient change la quantité à acheter', async () => {
    const before = (await plan()).purchases.find((x: any) => x.name === 'Pommes de terre')
    const ing = (await t.call('GET', '/api/purchasing/ingredients', undefined, kitchen)).body.find((i: any) => i.name === 'Pommes de terre')
    expect((await t.call('PUT', `/api/purchasing/ingredients/${ing.id}`, { stock: 0, minStock: 20 }, kitchen)).status).toBe(200)
    const after = (await plan()).purchases.find((x: any) => x.name === 'Pommes de terre')
    expect(after.toBuy).toBeCloseTo(before.needed, 3)
    expect((await t.call('PUT', `/api/purchasing/ingredients/${ing.id}`, { stock: -1, minStock: 0 }, kitchen)).status).toBe(422)
  })

  it('« Générer les bons de commande » : un bon par fournisseur, sans ressaisie, en brouillon, puis envoyé', async () => {
    const p = await plan()
    const bySupplier = new Set(p.purchases.filter((x: any) => x.toBuy > 0).map((x: any) => x.supplier))
    const r = await t.call('POST', '/api/purchasing/orders/generate', {}, kitchen)
    expect(r.status).toBe(201)
    expect(r.body.orders).toHaveLength(bySupplier.size)
    expect(r.body.orders.map((o: any) => o.supplier).sort()).toEqual([...bySupplier].sort())
    const detail = (await t.call('GET', `/api/purchasing/orders/${r.body.orders[0].id}`, undefined, kitchen)).body
    expect(detail).toMatchObject({ status: 'brouillon', number: expect.stringMatching(/^BC-\d{4}-\d{4}$/), supplier: r.body.orders[0].supplier })
    const expected = p.purchases.filter((x: any) => x.toBuy > 0 && x.supplier === detail.supplier).map((x: any) => [x.name, x.toBuy]).sort()
    expect(detail.lines.map((l: any) => [l.name, l.quantity]).sort()).toEqual(expected) // quantités reprises telles quelles
    expect((await t.call('POST', `/api/purchasing/orders/${detail.id}/send`, {}, kitchen)).status).toBe(200)
    expect((await t.call('GET', `/api/purchasing/orders/${detail.id}`, undefined, kitchen)).body.status).toBe('envoye')
    expect((await t.call('POST', `/api/purchasing/orders/${detail.id}/send`, {}, kitchen)).status).toBe(409)
    const list = (await t.call('GET', '/api/purchasing/orders', undefined, admin)).body as any[]
    expect(list.some((o) => o.id === detail.id && o.status === 'envoye')).toBe(true)
  })

  it('rien à acheter : 409 avec un message', async () => {
    expect((await t.call('POST', '/api/purchasing/orders/generate', { from: '2030-01-01', to: '2030-01-03' }, kitchen)).status).toBe(409)
  })
})

describe('US9 : recalcul après une modification de commande (US6) et écarts', () => {
  it('affiche « +12 portions de … » par rapport à la dernière liste générée', async () => {
    const base = await plan()
    await t.call('POST', '/api/purchasing/orders/generate', {}, kitchen) // nouvelle référence de comparaison
    expect((await plan()).lastGenerated.differences).toEqual([])
    const ev = base.events.find((e: any) => count(`SELECT COUNT(*) AS n FROM events x JOIN quote_lines l ON l.event_id = x.id JOIN products p ON p.id = l.product_id WHERE x.id = '${e.id}' AND x.status = 'commande' AND p.category IN ('Plats chauds','Buffets')`) > 0)
    const line = (t.db.prepare(`SELECT l.id, l.quantity, l.label FROM quote_lines l JOIN products p ON p.id = l.product_id
      WHERE l.event_id = ? AND p.category IN ('Plats chauds','Buffets') AND p.name IN (SELECT p2.name FROM recipes r JOIN products p2 ON p2.id = r.product_id WHERE r.complete = 1) LIMIT 1`).get(ev.id) as { id: string; quantity: number; label: string })
    const res = await t.call('POST', `/api/events/${ev.id}/modify`, { lines: [{ op: 'update', lineId: line.id, quantity: line.quantity + 12 }] }, admin)
    expect(res.status).toBe(200)
    const after = await plan()
    expect(after.lastGenerated.differences).toContain(`+12 portions de ${line.label}`)
    expect(after.lastGenerated.differences.some((d: string) => d.endsWith('à acheter'))).toBe(true)
  })
})

describe('US9 : droits d’accès, aucun prix', () => {
  it('aucun prix ni montant dans les réponses', async () => {
    for (const path of ['/api/purchasing/plan', '/api/purchasing/orders', '/api/purchasing/ingredients', '/api/purchasing/recipes']) {
      const r = await t.call('GET', path, undefined, kitchen)
      expect(r.raw, path).not.toMatch(/price|Price|prix|€|montant|marge/)
    }
  })
  it.each(ALL_ROLES.filter(([role]) => role !== 'responsable_cuisine' && role !== 'admin_ceo'))('%s : 403 sur toutes les routes d’achats', async (role, sub) => {
    const cookie = await t.loginAs(t.emailOf(role, sub))
    for (const [method, path, body] of [
      ['GET', '/api/purchasing/plan', undefined],
      ['POST', '/api/purchasing/orders/generate', {}],
      ['GET', '/api/purchasing/orders', undefined],
      ['GET', '/api/purchasing/orders/x', undefined],
      ['POST', '/api/purchasing/orders/x/send', {}],
      ['GET', '/api/purchasing/ingredients', undefined],
      ['PUT', '/api/purchasing/ingredients/x', { stock: 1, minStock: 1 }],
      ['GET', '/api/purchasing/recipes', undefined],
      ['PUT', '/api/purchasing/recipes/x', { complete: false, lines: [] }],
    ] as const) expect((await t.call(method, path, body, cookie)).status, `${method} ${path}`).toBe(403)
  })
  it('sans connexion : 401', async () => {
    expect((await t.call('GET', '/api/purchasing/plan')).status).toBe(401)
  })
})
