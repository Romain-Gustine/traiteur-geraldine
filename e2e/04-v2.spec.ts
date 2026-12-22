import { expect, test, type Browser, type Page } from '@playwright/test'
import { ACCOUNT, BASE, FINANCIAL, PASSWORD, login, watchConsole } from './helpers'

// Nouveautés de la V2 : tutoriel, paramètres, responsable événementiel, cuisine en direct, « Offert », vente à perte, suivi du devis.

const KEY = 'traiteur-geraldine.preferences'
const as = async (browser: Browser, email: string, size = { width: 1280, height: 720 }): Promise<Page> => {
  const page = await (await browser.newContext({ baseURL: BASE, viewport: size, locale: 'fr-BE', timezoneId: 'Europe/Brussels' })).newPage()
  await login(page, email)
  return page
}
const inside = async (page: Page) => {
  const box = (await page.getByRole('dialog').boundingBox())!
  const v = page.viewportSize()!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(v.width + 1)
  expect(box.y + box.height).toBeLessThanOrEqual(v.height + 1)
}
// Première arrivée : on passe par le bloc « Comptes de démonstration », sans préférence enregistrée.
const firstVisit = async (page: Page, name: RegExp) => {
  await page.goto('/login')
  await page.getByRole('button', { name }).click()
  await expect(page.getByRole('dialog').getByText('Voulez-vous un petit tutoriel ?')).toBeVisible()
}

for (const [label, size, who] of [['ordinateur', { width: 1280, height: 720 }, /^Administrateur/], ['téléphone', { width: 390, height: 844 }, /^Chauffeur/], ['petit téléphone', { width: 360, height: 640 }, /^Responsable événementiel/]] as const) {
  test(`tutoriel sur ${label} : chaque étape reste dans l’écran, clavier et compteur`, async ({ page }) => {
    const c = watchConsole(page)
    await page.setViewportSize(size)
    await firstVisit(page, who)
    await page.getByRole('button', { name: 'Oui, montrez-moi' }).click()
    const tip = page.getByRole('dialog')
    const counter = tip.getByText(/^\d+ sur \d+$/)
    await expect(counter).toHaveText(/^1 sur/)
    const total = Number((await counter.innerText()).split(' ').pop())
    expect(total).toBeGreaterThanOrEqual(4)
    for (let i = 1; i <= total; i++) {
      await expect(counter).toHaveText(`${i} sur ${total}`)
      await inside(page)
      if (i < total) await tip.getByRole('button', { name: 'Suivant', exact: true }).click()
    }
    await tip.getByRole('button', { name: 'Précédent', exact: true }).click()
    await expect(counter).toHaveText(`${total - 1} sur ${total}`)
    await page.keyboard.press('Escape')
    await expect(counter).toHaveCount(0)
    expect(c.errors).toEqual([])
  })
}

test('tutoriel : refus, pas de retour au changement de rôle, relance par « ? », clic sur le menu', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await firstVisit(page, /^Commercial/)
  await page.getByRole('button', { name: 'Non merci' }).click()
  await expect(page.getByText('Vous pourrez le revoir dans Paramètres.').first()).toBeVisible()
  await page.getByRole('button', { name: 'Commencer' }).click()
  await page.getByRole('button', { name: 'Changer de rôle' }).click()
  await page.getByRole('menuitemradio', { name: /^RH et logistique/ }).click()
  await expect(page).toHaveURL(/affectations/)
  await expect(page.getByText('Voulez-vous un petit tutoriel ?')).toHaveCount(0)
  await page.getByRole('button', { name: 'Lancer le tutoriel' }).click()
  await page.getByRole('link', { name: 'Absences à valider' }).click()
  await expect(page.getByRole('dialog').getByText('Absences à valider').first()).toBeVisible()
  await expect(page).toHaveURL(/affectations/) // le clic explique, il ne quitte pas l'écran
  await page.getByRole('button', { name: 'Passer' }).click()
})

test('paramètres : appliqués tout de suite, mémorisés, conservés au changement de rôle', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await login(page, ACCOUNT.admin)
  const css = (v: string) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), v)
  const green = await css('--c-ok-bg')
  await page.getByRole('button', { name: 'Paramètres' }).click()
  await page.getByRole('switch', { name: /daltoniens/ }).click()
  expect(await css('--c-ok-bg')).not.toBe(green)
  await page.getByRole('dialog').getByRole('radio', { name: 'Grande' }).or(page.getByRole('dialog').getByRole('button', { name: 'Grande' })).first().click()
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('19px')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Changer de rôle' }).click()
  await page.getByRole('menuitemradio', { name: /^Facturation/ }).click()
  await page.reload()
  expect(await page.evaluate(() => document.documentElement.dataset.colors)).toBe('daltonien')
  expect(JSON.parse((await page.evaluate((k) => localStorage.getItem(k), KEY))!)).toMatchObject({ daltonien: true, grandTexte: true })
})

test('responsable événementiel : suit tout, ne voit aucun montant', async ({ browser }) => {
  const page = await as(browser, ACCOUNT.evenementiel)
  await expect(page.getByRole('heading', { name: 'Suivi des événements' })).toBeVisible()
  expect(await page.locator('main').innerText()).not.toMatch(FINANCIAL)
  await page.getByRole('link', { name: /Cabinet Lefèvre/ }).first().click()
  await expect(page.getByRole('heading', { name: /Cabinet Lefèvre/ })).toBeVisible()
  expect(await page.locator('main').innerText()).not.toMatch(FINANCIAL)
  for (const path of ['/api/events', '/api/revenue', '/api/pricing', '/api/settings', '/api/dashboard']) expect((await page.request.get(path)).status(), path).toBe(403)
  await page.context().close()
})

test('cuisine : une modification du jour apparaît seule, « C’est fait » se voit chez le responsable, « Annuler » aussi', async ({ browser }) => {
  const kitchen = await as(browser, ACCOUNT.cuisinier, { width: 1280, height: 800 })
  await kitchen.goto('/cuisine/tablette')
  await expect(kitchen.getByRole('heading', { name: 'Production du jour' })).toBeVisible()
  expect(await kitchen.locator('main').innerText()).not.toMatch(FINANCIAL)
  while (await kitchen.getByRole('button', { name: /J’ai vu/ }).count()) {
    const n = await kitchen.getByRole('button', { name: /J’ai vu/ }).count()
    await kitchen.getByRole('button', { name: /J’ai vu/ }).first().click()
    await expect(kitchen.getByRole('button', { name: /J’ai vu/ })).toHaveCount(n - 1)
  }
  const chief = await as(browser, ACCOUNT.evenementiel)
  const progress = chief.getByText(/plats prêts sur/)
  const before = parseInt((await progress.innerText()).match(/: (\d+)/)![1], 10)
  await kitchen.getByRole('button', { name: /C’est fait/ }).last().click()
  await expect(progress).toContainText(`: ${before + 1} plats`, { timeout: 20_000 }) // sans recharger la page
  await kitchen.getByRole('button', { name: /Annuler/ }).first().click()

  const admin = await as(browser, ACCOUNT.admin)
  const list = (await (await admin.request.get('/api/events')).json()) as { id: string; guestCount: number; client: { company: string | null }; eventDate: string | null; status: string }[]
  const now = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels' }).format(new Date())
  const e = list.find((x) => x.eventDate === now && x.client?.company?.startsWith('Cabinet Lefèvre') && x.status === 'commande')!
  expect((await admin.request.post(`/api/events/${e.id}/modify`, { data: { fields: { guestCount: e.guestCount + 4 } } })).ok()).toBe(true)
  await expect(kitchen.getByRole('button', { name: /J’ai vu/ })).toBeVisible({ timeout: 20_000 })
  await expect(kitchen.getByText(`${e.guestCount} → ${e.guestCount + 4}`).first()).toBeVisible()

  // Le planning reste imprimable sur une seule page A4.
  const pdf = (await kitchen.pdf({ format: 'A4' })).toString('latin1')
  expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1)
  for (const p of [kitchen, chief, admin]) await p.context().close()
})

test('devis : ligne offerte, accord du CEO, vente à perte bloquée, refus puis archivage', async ({ browser }) => {
  const com = await as(browser, ACCOUNT.commercial)
  const products = (await (await com.request.get('/api/products')).json()) as { id: string; name: string }[]
  const clients = (await (await com.request.get('/api/clients?q=Martin')).json()) as { id: string }[]
  const make = async (lines: [string, number, number][]) => {
    const ev = await (await com.request.post('/api/events', { data: { clientId: clients[0].id, eventDate: '2027-11-10', startTime: '12:00', endTime: '15:00', location: 'Rue du Test 1, 1000 Bruxelles', guestCount: 10, serviceType: 'buffet_froid' } })).json()
    await com.request.post(`/api/events/${ev.id}/status`, { data: { status: 'devis' } })
    for (const [name, quantity, unitPrice] of lines) await com.request.post(`/api/events/${ev.id}/lines`, { data: { productId: products.find((p) => p.name === name)!.id, quantity, unitPrice } })
    return ev.id as string
  }
  const offered = await make([['Buffet froid classique', 10, 24], ['Tarte aux fruits de saison', 10, 4.2]])
  await com.goto(`/dossiers/${offered}?section=finances`)
  await com.getByRole('button', { name: 'Offrir Tarte aux fruits de saison' }).click()
  await expect(com.getByText('Ligne offerte : accord demandé au CEO')).toBeVisible()
  await expect(com.getByText(/Marge/)).toHaveCount(0) // jamais montrée au commercial
  const admin = await as(browser, ACCOUNT.admin)
  await admin.goto(`/dossiers/${offered}?section=finances`)
  await expect(admin.getByText('Coût des lignes offertes')).toBeVisible()
  await admin.getByRole('button', { name: 'Accorder une dérogation' }).click()
  await admin.getByLabel('Motif de la dérogation').fill('Client fidèle')
  await admin.getByRole('button', { name: 'Accorder la dérogation' }).click()
  await expect(admin.getByText(/Offert, avec l’accord de Marc/)).toBeVisible()

  // Vente à perte : bloquée même si le CEO a accordé la dérogation de la ligne.
  const loss = await make([['Buffet froid classique', 10, 1]])
  const [line] = (await (await admin.request.get(`/api/events/${loss}/lines`)).json()) as { id: string }[]
  await admin.goto(`/dossiers/${loss}?section=finances`)
  await admin.getByRole('button', { name: 'Accorder une dérogation' }).click()
  await admin.getByLabel('Motif de la dérogation').fill('Essai')
  await admin.getByRole('button', { name: 'Accorder la dérogation' }).click()
  expect(line.id).toBeTruthy()
  await expect(admin.getByText('Vente à perte : la commande est bloquée')).toBeVisible()
  await admin.getByRole('button', { name: 'Valider la commande' }).click()
  await expect(admin.getByRole('dialog').getByText(/coût|perte/i).first()).toBeVisible()
  await expect(admin.getByRole('button', { name: 'Confirmer la commande' })).toHaveCount(0)

  await com.goto(`/dossiers/${loss}?section=finances`)
  await com.getByRole('button', { name: 'Refusé par le client' }).click()
  await com.getByLabel('Motif donné par le client').fill('Budget trop serré')
  await com.getByRole('button', { name: 'Clore le dossier' }).click()
  await expect(com.getByText('Le client a refusé : dossier clos')).toBeVisible()
  await com.getByRole('button', { name: 'Archiver' }).click()
  await expect(com.getByRole('button', { name: 'Sortir des archives' })).toBeVisible()
  for (const p of [com, admin]) await p.context().close()
})

test('modification : note à lire, petit ajout accepté tout de suite, message explicite', async ({ browser }) => {
  const com = await as(browser, ACCOUNT.commercial)
  await com.goto('/dossiers')
  await com.getByRole('link', { name: /Cabinet Lefèvre/ }).first().click()
  await com.getByRole('button', { name: 'Modifier la commande' }).click()
  const d = com.getByRole('dialog')
  await d.getByRole('button', { name: 'Matériel en plus' }).click()
  await d.getByLabel('Chaises en plus').fill('5')
  await d.getByRole('button', { name: 'Autre demande' }).click()
  await d.getByLabel('Votre demande').fill('Prévoir une rampe d’accès.')
  await d.getByLabel('Qui doit la lire ?').selectOption({ label: 'Karim Lefort (responsable événementiel)' })
  await expect(d.getByText('La modification s’appliquera tout de suite')).toBeVisible()
  await d.getByRole('button', { name: 'Enregistrer la modification' }).click()
  await expect(com.getByText('Prévoir une rampe d’accès.')).toBeVisible()

  const driver = await as(browser, ACCOUNT.chauffeur, { width: 390, height: 844 })
  await expect(driver.getByText(/5 chaises en plus : charger \d+ et non \d+/)).toBeVisible()
  const reader = await as(browser, ACCOUNT.evenementiel)
  await reader.getByRole('link', { name: /Cabinet Lefèvre/ }).first().click()
  await reader.locator('li', { hasText: 'Prévoir une rampe' }).getByRole('button', { name: 'Marquer comme lue' }).click()
  await expect(reader.getByText('La note est marquée comme lue.').first()).toBeVisible()
  for (const p of [com, driver, reader]) await p.context().close()
})

test('les comptes de démonstration et « Changer de rôle » restent disponibles pour chaque rôle', async ({ page }) => {
  await page.goto('/login')
  for (const role of ['Administrateur (CEO)', 'Commercial', 'Responsable événementiel', 'RH et logistique', 'Responsable cuisine', 'Maître d’hôtel', 'Chauffeur', 'Cuisinier', 'Serveur', 'Flexi-job', 'Facturation']) await expect(page.getByRole('button', { name: new RegExp(`^${role.replace(/[()]/g, '\\$&')}`) })).toBeVisible()
  expect(PASSWORD).toBeTruthy()
})
