// US8 : facturation en fin d'événement. Liste « À facturer », facture préremplie, numéro serveur, TVA, export CSV, droits.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { formatInvoiceNumber } from '../src/domain/invoice.ts'
import { todayIso } from '../src/domain/format.ts'
import { ALL_ROLES, createOrderedEvent, startTestApi, type TestApi } from './testkit.ts'

let t: TestApi
let billing: string
let admin: string
beforeAll(async () => {
  t = await startTestApi()
  billing = await t.loginAs(t.emailOf('facturation'))
  admin = await t.loginAs(t.emailOf('admin_ceo'))
})
afterAll(() => t.close())

// Un dossier Commandé aujourd'hui, modifié (quantités et prix finaux), démarré puis clôturé par l'administrateur.
async function closedEvent(opts: { guests?: number } = {}) {
  const id = await createOrderedEvent(t, todayIso(), { guests: opts.guests ?? 20, start: '06:00', end: '07:00' })
  await t.call('POST', `/api/sheets/${id}/start`, {}, admin)
  await t.call('POST', `/api/sheets/${id}/close`, {}, admin)
  return id
}

describe('US8 : liste « À facturer »', () => {
  it('contient les dossiers clôturés non facturés, du plus ancien au plus récent', async () => {
    const r = await t.call('GET', '/api/invoices/to-invoice', undefined, billing)
    expect(r.status).toBe(200)
    expect(r.body.length).toBeGreaterThanOrEqual(2)
    const dates = r.body.map((e: any) => e.eventDate)
    expect([...dates].sort()).toEqual(dates)
    const ids = r.body.map((e: any) => e.eventId)
    const invoiced = (t.db.prepare('SELECT event_id FROM invoices').all() as { event_id: string }[]).map((x) => x.event_id)
    for (const i of invoiced) expect(ids).not.toContain(i)
    for (const e of r.body) expect((t.db.prepare('SELECT status FROM events WHERE id = ?').get(e.eventId) as { status: string }).status).toBe('cloture')
  })

  it('un événement qui vient d’être clôturé apparaît dans la liste ; la facturation est prévenue', async () => {
    const id = await closedEvent()
    const r = await t.call('GET', '/api/invoices/to-invoice', undefined, billing)
    expect(r.body.map((e: any) => e.eventId)).toContain(id)
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE kind = 'cloture' AND event_id = ?").get(id)).toEqual({ n: 1 })
  })
})

describe('US8 : facture préremplie, sans ressaisie', () => {
  it('reprend les quantités et prix FINAUX après modification de la commande (US6)', async () => {
    const id = await createOrderedEvent(t, todayIso(), { guests: 30, price: 24, start: '05:00', end: '06:00' })
    const line = (await t.call('GET', `/api/events/${id}/lines`, undefined, admin)).body[0]
    await t.call('POST', `/api/events/${id}/modify`, { lines: [{ op: 'update', lineId: line.id, quantity: 35, unitPrice: 25 }] }, admin)
    await t.call('POST', `/api/sheets/${id}/start`, {}, admin)
    await t.call('POST', `/api/sheets/${id}/close`, {}, admin)
    const inv = (await t.call('GET', `/api/invoices/event/${id}`, undefined, billing)).body
    expect(inv.issued).toBe(false)
    expect(inv.lines).toEqual([expect.objectContaining({ label: 'Buffet froid classique', quantity: 35, unitPrice: 25, total: 875, vatRate: 12 })])
    expect(inv.vat).toEqual([{ rate: 12, base: 875, vat: 105 }])
    expect(inv).toMatchObject({ totalExcl: 875, totalVat: 105, totalIncl: 980 })
  })

  it('la TVA est ventilée par catégorie de produit (plats 12 %, boissons 21 %)', async () => {
    const id = await createOrderedEvent(t, todayIso(), { guests: 10, start: '04:00', end: '05:00' })
    const commercial = await t.loginAs(t.emailOf('commercial'))
    const drinks = (await t.call('GET', '/api/products', undefined, commercial)).body.find((p: any) => p.name === 'Boissons softs et eaux')
    await t.call('POST', `/api/events/${id}/modify`, { lines: [{ op: 'add', productId: drinks.id, quantity: 10, unitPrice: 3.5 }] }, admin)
    await t.call('POST', `/api/sheets/${id}/start`, {}, admin)
    await t.call('POST', `/api/sheets/${id}/close`, {}, admin)
    const inv = (await t.call('GET', `/api/invoices/event/${id}`, undefined, billing)).body
    expect(inv.vat.map((v: any) => v.rate)).toEqual([12, 21])
    expect(inv.totalExcl).toBe(10 * 24 + 35)
  })

  it('un dossier non clôturé n’a pas de facture (404) et ne peut pas être facturé (409)', async () => {
    const commande = (t.db.prepare("SELECT id FROM events WHERE status = 'commande' LIMIT 1").get() as { id: string }).id
    expect((await t.call('GET', `/api/invoices/event/${commande}`, undefined, billing)).status).toBe(404)
    expect((await t.call('POST', `/api/invoices/event/${commande}/issue`, {}, billing)).status).toBe(409)
  })
})

describe('US8 : marquer comme facturé', () => {
  it('attribue un numéro de séquence annuelle par le serveur, fige les lignes, trace dans l’historique', async () => {
    const a = await closedEvent()
    const b = await closedEvent()
    const year = new Date().getFullYear()
    const before = (t.db.prepare('SELECT COUNT(*) AS n FROM invoices').get() as { n: number }).n
    const ra = await t.call('POST', `/api/invoices/event/${a}/issue`, { number: 'FA-1999-0001' }, billing) // un numéro envoyé par le navigateur est ignoré
    const rb = await t.call('POST', `/api/invoices/event/${b}/issue`, {}, admin)
    expect(ra.status).toBe(201)
    expect(ra.body.number).toBe(formatInvoiceNumber(year, before + 1))
    expect(rb.body.number).toBe(formatInvoiceNumber(year, before + 2))
    const frozen = (await t.call('GET', `/api/invoices/event/${a}`, undefined, billing)).body
    expect(frozen).toMatchObject({ issued: true, number: ra.body.number })
    expect(frozen.lines.length).toBeGreaterThan(0)
    const history = (await t.call('GET', `/api/events/${a}/history`, undefined, admin)).body as any[]
    expect(history.some((h) => h.field === 'facturation' && h.newValue.includes(ra.body.number) && h.changedBy === 'Anne Maes')).toBe(true)
    // plus dans « À facturer », présent dans les factures émises ; le dossier reste Clôturé et porte le numéro
    expect((await t.call('GET', '/api/invoices/to-invoice', undefined, billing)).body.map((e: any) => e.eventId)).not.toContain(a)
    expect((await t.call('GET', '/api/invoices/issued', undefined, billing)).body.map((i: any) => i.number)).toContain(ra.body.number)
    const ev = (await t.call('GET', `/api/events/${a}`, undefined, admin)).body
    expect(ev).toMatchObject({ status: 'cloture', invoiceNumber: ra.body.number })
  })

  it('refuse de facturer deux fois le même dossier (409)', async () => {
    const id = await closedEvent()
    expect((await t.call('POST', `/api/invoices/event/${id}/issue`, {}, billing)).status).toBe(201)
    expect((await t.call('POST', `/api/invoices/event/${id}/issue`, {}, billing)).status).toBe(409)
  })
})

describe('US8 : TVA configurable', () => {
  it('modifier un taux change le calcul ; un taux invalide est refusé ; la modification est tracée', async () => {
    const id = await closedEvent({ guests: 20 })
    const before = (await t.call('GET', `/api/invoices/event/${id}`, undefined, billing)).body
    expect((await t.call('PUT', '/api/invoices/vat/Buffets', { rate: 6 }, billing)).status).toBe(200)
    const after = (await t.call('GET', `/api/invoices/event/${id}`, undefined, billing)).body
    expect(after.vat[0].rate).toBe(6)
    expect(after.totalIncl).toBeLessThan(before.totalIncl)
    expect((await t.call('PUT', '/api/invoices/vat/Buffets', { rate: 150 }, billing)).status).toBe(422)
    expect((await t.call('PUT', '/api/invoices/vat/Inexistante', { rate: 6 }, billing)).status).toBe(404)
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE table_name = 'vat_rates' AND field = 'tva'").get()).toEqual({ n: 1 })
    await t.call('PUT', '/api/invoices/vat/Buffets', { rate: 12 }, billing)
  })
})

describe('US8 : export CSV de type Winbooks (fictif)', () => {
  it('exporte une facture : BOM, en-tête, écriture équilibrée, virgule décimale', async () => {
    const id = await closedEvent({ guests: 40 })
    const issued = (await t.call('POST', `/api/invoices/event/${id}/issue`, {}, billing)).body
    const invoiceId = (t.db.prepare('SELECT id FROM invoices WHERE number = ?').get(issued.number) as { id: string }).id
    const r = await t.call('GET', `/api/invoices/${invoiceId}/csv`, undefined, billing)
    expect(r.status).toBe(200)
    expect([...(await t.bytes(`/api/invoices/${invoiceId}/csv`, billing)).slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]) // BOM UTF-8 (lisible par Excel et les logiciels comptables)
    const rows = r.raw.trim().split('\r\n')
    expect(rows[0]).toBe('Journal;Piece;Date;Compte;Libelle;Debit;Credit;CodeTVA')
    expect(rows[1]).toContain(`VEN;${issued.number};`)
    const sum = (i: number) => rows.slice(1).reduce((s, row) => s + Number((row.split(';')[i] || '0').replace(',', '.')), 0)
    expect(sum(5)).toBeCloseTo(sum(6), 2)
    expect(t.db.prepare('SELECT exported_at FROM invoices WHERE id = ?').get(invoiceId)).not.toEqual({ exported_at: null })
  })
  it('l’export global ne reprend que les factures pas encore exportées', async () => {
    const id = await closedEvent()
    const n = (await t.call('POST', `/api/invoices/event/${id}/issue`, {}, billing)).body.number
    const first = await t.call('GET', '/api/invoices/export.csv', undefined, billing)
    expect(first.raw).toContain(n)
    const second = await t.call('GET', '/api/invoices/export.csv', undefined, billing)
    expect(second.raw).not.toContain(n)
    expect((await t.call('GET', '/api/invoices/export.csv?all=1', undefined, billing)).raw).toContain(n)
  })
})

describe('US8 : accès réservé à la facturation et à l’administrateur', () => {
  it.each(ALL_ROLES.filter(([role]) => role !== 'facturation' && role !== 'admin_ceo'))('%s : 403 sur toutes les routes de facturation, aucun montant reçu', async (role, sub) => {
    const cookie = await t.loginAs(t.emailOf(role, sub))
    const id = (t.db.prepare("SELECT id FROM events WHERE status = 'cloture' LIMIT 1").get() as { id: string }).id
    for (const [method, path, body] of [
      ['GET', '/api/invoices/to-invoice', undefined],
      ['GET', '/api/invoices/issued', undefined],
      ['GET', `/api/invoices/event/${id}`, undefined],
      ['POST', `/api/invoices/event/${id}/issue`, {}],
      ['GET', '/api/invoices/vat', undefined],
      ['PUT', '/api/invoices/vat/Buffets', { rate: 1 }],
      ['GET', '/api/invoices/export.csv', undefined],
      ['GET', '/api/invoices/x/csv', undefined],
    ] as const) {
      const r = await t.call(method, path, body, cookie)
      expect(r.status, `${method} ${path}`).toBe(403)
      expect(r.raw).not.toMatch(/total|FA-\d{4}|€|\d,\d\d/i)
    }
  })
  it('l’administrateur et la facturation y accèdent ; sans connexion : 401', async () => {
    expect((await t.call('GET', '/api/invoices/to-invoice', undefined, admin)).status).toBe(200)
    expect((await t.call('GET', '/api/invoices/to-invoice', undefined, billing)).status).toBe(200)
    expect((await t.call('GET', '/api/invoices/to-invoice')).status).toBe(401)
  })
  it('le terrain ne reçoit aucune facture : le planning et la fiche restent sans montant', async () => {
    const cookie = await t.loginAs(t.emailOf('employe_terrain', 'chauffeur'))
    const r = await t.call('GET', '/api/planning?range=upcoming', undefined, cookie)
    expect(r.raw).not.toMatch(/\bFA-\d{4}|total|price|prix/i)
  })
})
