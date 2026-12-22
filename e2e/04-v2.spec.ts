import { expect, test, type Browser, type Page } from '@playwright/test'
import { ACCOUNT, BASE, FINANCIAL, PASSWORD, addDays, login, today, watchConsole } from './helpers'

// Nouveautés de la V2 : tutoriel, paramètres, responsable événementiel, cuisine centrale, règle des 24 h, contrôles au départ, congés, relances.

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

// Événement confirmé pour demain matin (moins de 24 h), créé par l'API.
async function tomorrowOrder(com: Page, name: string): Promise<string> {
  const client = await (await com.request.post('/api/clients', { data: { firstName: 'Zoé', lastName: name, company: name, email: `${name.toLowerCase().replaceAll(' ', '')}@clients.example.com` } })).json()
  const ev = await (await com.request.post('/api/events', { data: { clientId: client.id, eventDate: addDays(today(), 1), startTime: '00:30', endTime: '02:00', location: 'Rue du Test 1, 1000 Bruxelles', guestCount: 10, serviceType: 'livraison' } })).json()
  await com.request.post(`/api/events/${ev.id}/status`, { data: { status: 'devis' } })
  const products = (await (await com.request.get('/api/products')).json()) as { id: string; name: string }[]
  await com.request.post(`/api/events/${ev.id}/lines`, { data: { productId: products.find((p) => p.name === 'Buffet froid classique')!.id, quantity: 10, unitPrice: 24 } })
  await com.request.put(`/api/events/${ev.id}/needs`, { data: { needs: { serveur: 0, chauffeur: 0, vehicule: 0 } } })
  const ok = await com.request.post(`/api/events/${ev.id}/validate`, { data: {} })
  expect(ok.ok(), await ok.text()).toBe(true)
  return ev.id
}

test('cuisinier : des plats, des quantités, des heures ; jamais un lieu ni un événement', async ({ browser }) => {
  const cook = await as(browser, ACCOUNT.cuisinier, { width: 390, height: 844 })
  await expect(cook.getByRole('heading', { name: 'Plats à préparer' })).toBeVisible()
  const text = await cook.locator('main').innerText()
  expect(text).toMatch(/Prêt à \d{2}:\d{2}/)
  expect(text).not.toMatch(FINANCIAL)
  expect(text).not.toMatch(/Fleurus|Lefèvre|Bruxelles|Itinéraire|couverts/)
  for (const path of ['/api/planning/tour', '/api/events']) expect((await cook.request.get(path)).ok(), path).toBe(false)
  // Le flexi-job planifié demain en cuisine voit sa journée, pas un événement.
  const flexi = await as(browser, ACCOUNT.flexi, { width: 390, height: 844 })
  await flexi.getByRole('tab', { name: 'Demain' }).click()
  await expect(flexi.getByText('Cuisine centrale').first()).toBeVisible()
  for (const p of [cook, flexi]) await p.context().close()
})

test('modification à moins de 24 h : avertissement, accord du CEO, puis application', async ({ browser }) => {
  const com = await as(browser, ACCOUNT.commercial)
  const id = await tomorrowOrder(com, 'Essai Tardif')
  await com.goto(`/dossiers/${id}`)
  await com.getByRole('button', { name: 'Modifier la commande' }).click()
  const d = com.getByRole('dialog')
  await expect(d.getByText('L’accord du CEO est nécessaire')).toBeVisible()
  await d.getByRole('button', { name: 'Nombre de personnes' }).click()
  await d.getByRole('textbox', { name: 'Nombre de personnes' }).fill('12')
  await d.getByRole('button', { name: 'Envoyer la demande d’accord' }).click()
  await expect(com.getByText('Modification en attente de l’accord du CEO')).toBeVisible()
  const admin = await as(browser, ACCOUNT.admin)
  await admin.goto('/modifications')
  await admin.locator('li', { hasText: 'Essai Tardif' }).getByRole('button', { name: /^Accepter/ }).click()
  await expect(admin.getByRole('status').filter({ hasText: 'La modification est appliquée' }).first()).toBeVisible()
  await com.reload()
  await expect(com.getByText('Modification en attente de l’accord du CEO')).toHaveCount(0)
  for (const p of [com, admin]) await p.context().close()
})

test('départ : les deux listes se cochent, un départ incomplet avertit puis se voit chez le CEO', async ({ browser }) => {
  const rh = await as(browser, ACCOUNT.rh)
  await rh.goto('/departs')
  const material = rh.getByRole('region', { name: 'Liste matériel' })
  await expect(material).toBeVisible() // le premier départ incomplet est déjà ouvert
  await expect(rh.getByRole('region', { name: 'Liste cuisine' }).getByRole('checkbox').first()).toBeDisabled()
  for (const box of await material.getByRole('checkbox').all()) if (!(await box.isChecked())) await box.click()
  await expect(material.getByText('Liste complète')).toBeVisible()

  const driver = await as(browser, ACCOUNT.chauffeur, { width: 390, height: 844 })
  await driver.getByRole('button', { name: 'Je pars' }).click()
  await expect(driver.getByRole('dialog').getByText('Partir avec une liste incomplète ?')).toBeVisible()
  await driver.getByRole('button', { name: 'Partir quand même' }).click()
  await expect(driver.getByRole('button', { name: 'Je pars' })).toHaveCount(0)

  const admin = await as(browser, ACCOUNT.admin)
  await expect(admin.getByText(/parti avec une liste incomplète/).first()).toBeVisible()
  for (const p of [rh, driver, admin]) await p.context().close()
})

test('congé validé : aucun forçage possible, même pour le CEO', async ({ browser }) => {
  const admin = await as(browser, ACCOUNT.admin)
  const list = (await (await admin.request.get('/api/assignments/events')).json()) as { id: string; eventDate: string }[]
  let tested = 0
  for (const e of list.slice(0, 12)) {
    const d = (await (await admin.request.get(`/api/assignments/events/${e.id}`)).json()) as { candidates: { id: string; name: string; conflicts: { kind: string }[] }[] }
    const away = d.candidates.find((c) => c.conflicts.some((x) => x.kind === 'absence'))
    if (!away) continue
    const r = await admin.request.post(`/api/assignments/events/${e.id}`, { data: { userId: away.id, forceReason: 'Essai de forçage' } })
    expect(r.status()).toBeGreaterThanOrEqual(400)
    tested++
    await admin.goto(`/affectations/${e.id}`)
    for (const tab of await admin.getByRole('tablist', { name: 'Poste' }).getByRole('tab').all()) {
      await tab.click()
      await expect(admin.getByRole('button', { name: `Forcer l’affectation de ${away.name}` })).toHaveCount(0)
    }
    break
  }
  expect(tested).toBe(1)
  await admin.context().close()
})

test('tunnel de vente : relance, refus du client, archivage retrouvable', async ({ browser }) => {
  const com = await as(browser, ACCOUNT.commercial)
  const products = (await (await com.request.get('/api/products')).json()) as { id: string; name: string }[]
  const clients = (await (await com.request.get('/api/clients?q=Martin')).json()) as { id: string }[]
  const ev = await (await com.request.post('/api/events', { data: { clientId: clients[0].id, eventDate: addDays(today(), 90), startTime: '12:00', endTime: '15:00', location: 'Rue du Test 1, 1000 Bruxelles', guestCount: 10, serviceType: 'buffet_froid' } })).json()
  await com.request.post(`/api/events/${ev.id}/status`, { data: { status: 'devis' } })
  await com.request.post(`/api/events/${ev.id}/lines`, { data: { productId: products.find((p) => p.name === 'Buffet froid classique')!.id, quantity: 10, unitPrice: 24 } })
  await com.goto(`/dossiers/${ev.id}`)
  await com.getByRole('button', { name: 'Marquer comme envoyé' }).click()
  await com.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click()
  await com.getByRole('button', { name: 'Noter une relance' }).click()
  await com.getByLabel('Réponse du client').fill('Réfléchit encore.')
  await com.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click()
  await expect(com.getByText('Relances (1)')).toBeVisible()
  await com.getByRole('button', { name: 'Refusé par le client' }).click()
  await com.getByLabel('Motif donné par le client').fill('Budget trop serré')
  await com.getByRole('button', { name: 'Clore le dossier' }).click()
  await com.getByRole('button', { name: 'Archiver' }).click()
  await expect(com.getByRole('button', { name: 'Sortir des archives' })).toBeVisible()
  await com.goto('/dossiers')
  await com.getByRole('tab', { name: /Archives/ }).click()
  await com.getByPlaceholder(/Client, date/).fill(ev.reference)
  await expect(com.getByText(ev.reference).first()).toBeVisible()
  await com.context().close()
})

test('les comptes de démonstration et « Changer de rôle » restent disponibles pour chaque rôle', async ({ page }) => {
  await page.goto('/login')
  for (const role of ['Administrateur (CEO)', 'Commercial', 'Responsable événementiel', 'RH et logistique', 'Responsable cuisine', 'Maître d’hôtel', 'Chauffeur', 'Cuisinier', 'Serveur', 'Flexi-job', 'Facturation']) await expect(page.getByRole('button', { name: new RegExp(`^${role.replace(/[()]/g, '\\$&')}`) })).toBeVisible()
  expect(PASSWORD).toBeTruthy()
})
