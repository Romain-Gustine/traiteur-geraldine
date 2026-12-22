import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, request, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import { ACCOUNT, BASE, FINANCIAL, PASSWORD, addDays, login, nearWeekday, today, watchConsole } from './helpers'

// Flux complet, de la demande client à la facturation, sur une instance séparée (base temporaire).
// Chaque rôle a sa propre session (contexte de navigateur) ; aucune erreur de console n'est tolérée.

const errors: string[] = []

async function as(browser: Browser, email: string): Promise<Page> {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1280, height: 900 }, locale: 'fr-BE', timezoneId: 'Europe/Brussels', acceptDownloads: true })
  const page = await ctx.newPage()
  const c = watchConsole(page)
  page.on('close', () => errors.push(...c.errors))
  await login(page, email)
  return page
}
async function api(email: string): Promise<APIRequestContext> {
  const ctx = await request.newContext({ baseURL: BASE })
  const r = await ctx.post('/api/auth/login', { data: { email, password: PASSWORD } })
  expect(r.ok()).toBe(true)
  return ctx
}
const shot = async (page: Page, name: string) => {
  mkdirSync(join('docs', 'captures', 'desktop'), { recursive: true })
  await page.waitForLoadState('networkidle')
  await page.screenshot({ path: join('docs', 'captures', 'desktop', `9${name}.png`), fullPage: true })
}
// Une vraie image PNG d'un pixel : le serveur vérifie le contenu, pas seulement l'extension.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const confirmDialog = (page: Page, name: string) => page.getByRole('dialog').getByRole('button', { name }).click()
const toast = (page: Page, text: string | RegExp) => expect(page.getByRole('status').filter({ hasText: text }).first()).toBeVisible()

test.describe.configure({ mode: 'serial' })

test('flux complet : demande → devis → commande → affectations → jour J → rapport → facturation', async ({ browser }) => {
  const D = nearWeekday()
  let eventUrl = ''
  let reference = ''

  // ---------- 1. Le commercial crée une demande, prépare le devis, se heurte au prix minimum et à la faisabilité ----------
  const commercial = await as(browser, ACCOUNT.commercial)
  await test.step('le commercial crée la demande et prépare le devis', async () => {
    await commercial.goto('/dossiers/nouveau')
    await commercial.getByLabel('Rechercher un client existant').fill('Martin')
    await commercial.getByRole('button', { name: /Élodie Martin/ }).click()
    await commercial.getByLabel('Date souhaitée').fill(D)
    await commercial.getByLabel('Heure de début', { exact: true }).fill('12:00')
    await commercial.getByLabel('Heure de fin', { exact: true }).fill('16:00')
    await commercial.getByLabel('Lieu (adresse)').fill('Rue de l’Essai 1, 1000 Bruxelles')
    await commercial.getByLabel('Nombre de personnes').fill('1500')
    await commercial.getByLabel('Type de prestation').selectOption('buffet_froid')
    await commercial.getByLabel('Contact sur place').fill('M. Essai, 0470 00 00 00')
    await commercial.getByRole('button', { name: 'Préparer le devis' }).click()
    await expect(commercial.getByRole('heading', { name: 'Menu et prix' })).toBeVisible()
    reference = (await commercial.locator('main').getByText(/^EV-\d{4}-\d{4}$/).first().innerText()).trim()
    eventUrl = new URL(commercial.url()).pathname
    expect(reference).toMatch(/^EV-\d{4}-\d{4}$/)
    await commercial.getByLabel('Ajouter un produit du catalogue').selectOption({ label: 'Buffet froid classique (24,00 €)' })
    await commercial.getByLabel('Quantité', { exact: true }).fill('1500')
    await commercial.getByRole('button', { name: 'Ajouter', exact: true }).click()
    await toast(commercial, 'est ajouté au devis')
    await commercial.getByLabel('Prix unitaire de Buffet froid classique (€)').fill('17')
    await commercial.getByLabel('Prix unitaire de Buffet froid classique (€)').blur()
    await expect(commercial.getByText(/Prix inférieur au minimum de/)).toBeVisible()
  })

  await test.step('blocage de prix minimum et de faisabilité à la validation (le dossier reste en Devis)', async () => {
    await commercial.getByRole('button', { name: 'Valider la commande' }).click()
    await expect(commercial.getByText('La commande ne peut pas encore être validée')).toBeVisible()
    await expect(commercial.getByText(/sous le prix minimum/).first()).toBeVisible()
    await expect(commercial.getByText(/Il manque \d+ serveurs/).first()).toBeVisible()
    await shot(commercial, '1-flux-validation-bloquee')
    await commercial.getByRole('dialog').getByRole('button', { name: 'Fermer' }).last().click()
    await commercial.getByRole('button', { name: 'Demander une dérogation' }).click()
    await expect(commercial.getByRole('dialog').getByText('Brasserie du Parc')).toBeVisible()
    await commercial.getByLabel('Raison').selectOption({ label: 'Client particulier' })
    await commercial.getByLabel('Motif').fill('Très gros volume (test e2e)')
    await commercial.getByRole('button', { name: 'Envoyer la demande au CEO' }).click()
    await toast(commercial, 'La demande est envoyée au CEO')
  })

  // ---------- 2. L'admin accorde la dérogation de prix, puis force la faisabilité ----------
  const admin = await as(browser, ACCOUNT.admin)
  await test.step('dérogation de prix par l’admin, puis forçage de la faisabilité avec justification', async () => {
    await admin.goto(`${eventUrl}?section=devis`)
    await expect(admin.getByText('Dérogation demandée au CEO')).toBeVisible()
    await admin.getByRole('button', { name: 'Accorder la dérogation…' }).click()
    await admin.getByLabel('Motif').fill('Gros volume : marge réduite acceptée (test e2e)')
    await admin.getByRole('button', { name: 'Accorder la dérogation', exact: true }).click()
    await toast(admin, 'La dérogation a été accordée')
    // La faisabilité reste bloquante : le forçage n'est possible qu'avec une justification.
    await admin.getByRole('button', { name: 'Valider la commande' }).click()
    await expect(admin.getByText(/Il manque \d+ serveurs/).first()).toBeVisible()
    await expect(admin.getByText(/sous le prix minimum/)).toHaveCount(0)
    const force = admin.getByRole('dialog').getByRole('button', { name: 'Forcer la validation' })
    await expect(force).toBeDisabled()
    await admin.getByLabel('Justification du forçage').fill('Renforts externes prévus avec le client (test e2e)')
    await force.click()
    await toast(admin, 'validée par forçage')
    await expect(admin.getByText('Commandé').first()).toBeVisible()
  })

  await test.step('l’admin ramène la commande à 40 personnes (modification directe, tracée)', async () => {
    await admin.getByRole('button', { name: 'Modifier la commande' }).click()
    const panel = admin.getByRole('dialog')
    await panel.getByRole('button', { name: 'Nombre de personnes' }).click()
    await panel.getByRole('textbox', { name: 'Nombre de personnes' }).fill('40')
    await panel.getByRole('button', { name: 'Enregistrer la modification' }).click()
    await toast(admin, 'La modification est enregistrée')
    await admin.getByRole('tab', { name: 'Historique' }).click()
    await expect(admin.getByText(/Nombre de personnes/).first()).toBeVisible()
    await expect(admin.getByText(/Forçage de la faisabilité/)).toBeVisible() // historique
  })

  // ---------- 3. La RH affecte ----------
  const rh = await as(browser, ACCOUNT.rh)
  await test.step('la RH affecte un chauffeur, un maître d’hôtel et un véhicule', async () => {
    await rh.goto('/affectations')
    await rh.getByRole('link', { name: new RegExp(reference) }).click()
    await expect(rh.getByRole('heading', { name: /^Déjà affectés/ })).toBeVisible()
    await expect(rh.getByRole('status').filter({ hasText: /Il manque .*1 chauffeur/ }).first()).toBeVisible()
    await rh.getByRole('tab', { name: /Chauffeurs 0\/1/ }).click()
    await rh.getByRole('button', { name: /^Affecter / }).first().click()
    await expect(rh.getByRole('tab', { name: /Chauffeurs 1\/1/ })).toBeVisible()
    await rh.getByRole('tab', { name: /Maîtres d’hôtel/ }).click()
    await rh.getByRole('button', { name: 'Affecter Thomas Peeters' }).click()
    await expect(rh.getByRole('tab', { name: /Maîtres d’hôtel 1/ })).toBeVisible()
    await rh.getByRole('tab', { name: /Véhicules 0\/1/ }).click()
    await rh.getByRole('button', { name: /^Affecter / }).first().click()
    await expect(rh.getByRole('tab', { name: /Véhicules 1\/1/ })).toBeVisible()
    await shot(rh, '2-flux-affectations')
  })

  // ---------- 4. Le planning d'un chauffeur et la fiche simplifiée du maître d'hôtel ----------
  await test.step('planning du chauffeur : sans donnée financière, imprimable', async () => {
    const chauffeur = await as(browser, ACCOUNT.chauffeur)
    await expect(chauffeur.getByRole('heading', { name: 'Ma tournée du jour' })).toBeVisible()
    await expect(chauffeur.getByText(/Fleurus/).first()).toBeVisible()
    await expect(chauffeur.getByRole('link', { name: 'Itinéraire' }).first()).toBeVisible()
    expect(await chauffeur.locator('main').innerText()).not.toMatch(/couverts|personnes/) // ni couverts, ni détails de l'événement
    expect(await chauffeur.locator('main').innerText()).not.toMatch(FINANCIAL)
    await chauffeur.emulateMedia({ media: 'print' })
    await expect(chauffeur.getByRole('navigation', { name: 'Navigation principale' })).toBeHidden()
    await chauffeur.emulateMedia({ media: 'screen' })
    await chauffeur.context().close()
  })

  await test.step('fiche simplifiée du maître d’hôtel (menu sans prix, contact sur place)', async () => {
    const maitre = await as(browser, ACCOUNT.maitre)
    await maitre.goto(eventUrl.replace('/dossiers/', '/fiche/'))
    await expect(maitre.getByRole('heading', { name: 'Menu' })).toBeVisible()
    await expect(maitre.getByText('M. Essai, 0470 00 00 00')).toBeVisible()
    await expect(maitre.getByText('Buffet froid classique')).toBeVisible()
    expect(await maitre.locator('main').innerText()).not.toMatch(FINANCIAL)
    await maitre.context().close()
  })

  // ---------- 5. Modification à plus de 24 h : libre, et chaque équipe est prévenue ----------
  await test.step('le commercial change l’horaire à plus de 24 h : appliqué tout de suite, sans accord', async () => {
    await commercial.goto(eventUrl)
    await commercial.getByRole('button', { name: 'Modifier la commande' }).click()
    const panel = commercial.getByRole('dialog')
    await panel.getByRole('button', { name: 'Horaires' }).click()
    await panel.getByLabel('Heure de début').fill('11:00')
    await panel.getByRole('button', { name: 'Enregistrer la modification' }).click()
    await toast(commercial, 'La modification est enregistrée')
  })

  await test.step('la cuisine et la RH sont notifiées avec l’ancienne et la nouvelle valeur', async () => {
    const cuisine = await as(browser, ACCOUNT.cuisine)
    await expect(cuisine.getByRole('link', { name: /Notifications : \d+ non lue/ })).toBeVisible()
    await cuisine.goto('/notifications')
    await expect(cuisine.getByText(/Nombre de personnes : 1500 → 40/).first()).toBeVisible()
    expect(await cuisine.locator('main').innerText()).not.toMatch(/€/)
    await cuisine.context().close()
    await rh.goto('/notifications')
    await expect(rh.getByText(/Heure de début : 12:00 → 11:00/).first()).toBeVisible()
  })

  await test.step('tableau de bord du CEO', async () => {
    await admin.goto('/tableau-de-bord')
    await expect(admin.getByText('Événements de la semaine')).toBeVisible()
    await expect(admin.getByRole('heading', { name: /^À traiter/ })).toBeVisible()
    const day = admin.getByRole('tab', { name: new RegExp(`${D.slice(8, 10)}/${D.slice(5, 7)}`) })
    if ((await day.count()) === 0) await admin.getByRole('button', { name: 'Semaine suivante' }).click()
    await day.click()
    await expect(admin.getByRole('link', { name: new RegExp(reference) })).toBeVisible()
    await shot(admin, '4-flux-tableau-de-bord')
  })

  // ---------- 6. Jour J : démarrer, rapport, clôturer (événement du jour créé par l'API) ----------
  let todayEventUrl = ''
  await test.step('mise en place d’un événement du jour (API) affecté au maître d’hôtel', async () => {
    const com = await api(ACCOUNT.commercial)
    const client = await (await com.post('/api/clients', { data: { lastName: 'Essai-E2E', firstName: 'Zoé', company: 'Société Essai E2E', email: `e2e-${Date.now()}@clients.example.com` } })).json()
    const ev = await (await com.post('/api/events', { data: { clientId: client.id, eventDate: today(), startTime: '16:00', endTime: '20:00', location: 'Rue du Jour J 3, 1000 Bruxelles', guestCount: 10, serviceType: 'buffet_froid' } })).json()
    await com.post(`/api/events/${ev.id}/status`, { data: { status: 'devis' } })
    const products = await (await com.get('/api/products')).json()
    const product = products.find((p: { name: string }) => p.name === 'Buffet froid classique')
    await com.post(`/api/events/${ev.id}/lines`, { data: { productId: product.id, quantity: 10, unitPrice: 24 } })
    await com.put(`/api/events/${ev.id}/needs`, { data: { needs: { serveur: 0, chauffeur: 0, vehicule: 0 } } })
    expect((await com.post(`/api/events/${ev.id}/validate`, { data: {} })).ok()).toBe(true)
    const hr = await api(ACCOUNT.rh)
    const detail = await (await hr.get(`/api/assignments/events/${ev.id}`)).json()
    const thomas = detail.candidates.find((c: { name: string }) => c.name === 'Thomas Peeters')
    expect((await hr.post(`/api/assignments/events/${ev.id}`, { data: { userId: thomas.id } })).ok()).toBe(true)
    todayEventUrl = `/fiche/${ev.id}`
  })

  await test.step('le maître d’hôtel démarre l’événement, rédige et envoie le rapport, puis clôture', async () => {
    const maitre = await as(browser, ACCOUNT.maitre)
    await maitre.getByRole('link', { name: /Société Essai E2E/ }).click()
    await expect(maitre).toHaveURL(new RegExp(todayEventUrl))
    await maitre.getByRole('button', { name: 'Démarrer l’événement' }).click()
    await confirmDialog(maitre, 'Démarrer l’événement')
    await expect(maitre.getByText('En cours').first()).toBeVisible()
    await maitre.getByRole('tab', { name: 'Rapport' }).click()
    await maitre.getByLabel('Déroulement').fill('Service sans accroc, tout le monde est parti ravi.')
    await maitre.getByLabel('Remarques du client').fill('Très satisfait.')
    await maitre.getByLabel('Écarts constatés (quantités, horaires)').fill('12 convives au lieu de 10.')
    await maitre.getByRole('button', { name: 'Signaler un incident' }).click()
    await maitre.getByLabel('Nature').selectOption({ label: 'Matériel' })
    await maitre.getByLabel('Que s’est-il passé ?').fill('Un verre cassé.')
    await maitre.getByRole('button', { name: 'Enregistrer l’incident' }).click()
    await toast(maitre, 'L’incident est signalé')
    await maitre.getByLabel('Ajouter des photos').setInputFiles({ name: 'buffet.png', mimeType: 'image/png', buffer: PNG })
    await toast(maitre, 'La photo est ajoutée')
    await maitre.getByRole('button', { name: 'Enregistrer le brouillon' }).click()
    await toast(maitre, 'Le brouillon du rapport est enregistré')
    await shot(maitre, '5-flux-rapport')
    await maitre.getByRole('button', { name: 'Envoyer le rapport' }).click()
    await confirmDialog(maitre, 'Envoyer le rapport')
    await toast(maitre, 'Le rapport est envoyé')
    await maitre.getByRole('button', { name: 'Clôturer l’événement' }).click()
    await confirmDialog(maitre, 'Clôturer l’événement')
    await expect(maitre.getByText('Clôturé').first()).toBeVisible()
    await maitre.context().close()
  })

  // ---------- 7. Rapport lu par le responsable événementiel et les RH ; facture déjà créée ----------
  await test.step('le rapport arrive chez le responsable événementiel ; les RH ne voient que l’incident', async () => {
    const lead = await as(browser, ACCOUNT.evenementiel)
    await lead.goto('/rapports')
    await lead.getByText(/Société Essai E2E/).click()
    await expect(lead.getByText('Service sans accroc').first()).toBeVisible()
    await lead.context().close()
    await rh.goto('/rapports')
    await rh.getByText(/Société Essai E2E/).click()
    await expect(rh.getByText('Un verre cassé.')).toBeVisible()
    await expect(rh.getByText('Service sans accroc')).toHaveCount(0)
    await commercial.goto('/rapports')
    await expect(commercial).not.toHaveURL(/rapports/)
  })

  await test.step('la facture s’est créée à la clôture : la facturation la vérifie, l’exporte et la transmet', async () => {
    const billing = await as(browser, ACCOUNT.facturation)
    await billing.getByRole('link', { name: /Société Essai E2E/ }).click()
    await expect(billing.getByRole('heading', { name: /^Facture FA-\d{4}-\d{4}/ })).toBeVisible()
    await expect(billing.getByText('Rapport du maître d’hôtel reçu')).toBeVisible()
    await expect(billing.getByText('Service sans accroc')).toHaveCount(0) // seulement le fait qu'il est reçu
    await expect(billing.getByText('Total TTC')).toBeVisible()
    await shot(billing, '6-flux-facture')
    const [download] = await Promise.all([billing.waitForEvent('download'), billing.getByRole('link', { name: 'Exporter en CSV' }).click()])
    expect(download.suggestedFilename()).toMatch(/^FA-\d{4}-\d{4}\.csv$/)
    expect(readFileSync(await download.path(), 'utf8')).toContain('Journal;Piece;Date;Compte;Libelle;Debit;Credit;CodeTVA')
    await billing.getByRole('button', { name: 'Marquer comme transmise' }).click()
    await expect(billing.getByRole('button', { name: 'Marquer comme transmise' })).toHaveCount(0)
    await billing.context().close()
  })

  // ---------- 8. Absence demandée puis validée ----------
  await test.step('une absence est demandée par le chauffeur, puis validée par la RH', async () => {
    const chauffeur = await as(browser, ACCOUNT.chauffeur)
    const from = addDays(today(), 60)
    await chauffeur.goto('/mes-absences')
    await chauffeur.getByRole('button', { name: 'Nouvelle demande' }).click()
    await chauffeur.getByLabel('Du', { exact: true }).fill(from)
    await chauffeur.getByLabel('Au (inclus)').fill(addDays(from, 2))
    await chauffeur.getByRole('button', { name: 'Envoyer la demande' }).click()
    await toast(chauffeur, 'La demande est enregistrée')
    await expect(chauffeur.getByText('En attente de validation').first()).toBeVisible()
    await rh.goto('/absences')
    await rh.locator('li', { hasText: 'Luc Janssens' }).filter({ hasText: `${from.slice(8, 10)}/${from.slice(5, 7)}/${from.slice(0, 4)}` }).getByRole('button', { name: /^Valider/ }).click()
    await toast(rh, /est validée/)
    await chauffeur.reload()
    await expect(chauffeur.getByText('Validée').first()).toBeVisible()
    await chauffeur.context().close()
  })

  // ---------- 9. Achats et bon de commande ----------
  await test.step('le responsable cuisine calcule les achats et génère un bon de commande', async () => {
    const cuisine = await as(browser, ACCOUNT.cuisine)
    await cuisine.getByRole('tab', { name: /Alertes/ }).click()
    await expect(cuisine.getByText(/recette incomplète, .* portions non calculées/).first()).toBeVisible() // blocage clair
    await cuisine.getByRole('tab', { name: 'À acheter' }).click()
    await cuisine.getByRole('button', { name: 'Générer les bons de commande' }).click()
    await confirmDialog(cuisine, 'Générer quand même')
    await toast(cuisine, /bons? de commande créé/)
    await expect(cuisine.getByRole('tab', { name: 'Bons de commande', selected: true })).toBeVisible()
    await cuisine.getByRole('link', { name: /BC-\d{4}-\d{4}/ }).first().click()
    await expect(cuisine.getByRole('heading', { name: /Bon de commande BC-/ })).toBeVisible()
    await shot(cuisine, '7-flux-bon-de-commande')
    await cuisine.getByRole('button', { name: 'Marquer comme envoyé' }).click()
    await confirmDialog(cuisine, 'Marquer comme envoyé')
    await expect(cuisine.getByText('Envoyé').first()).toBeVisible()
    await cuisine.context().close()
  })

  await commercial.context().close()
  await admin.context().close()
  await rh.context().close()
  expect(errors).toEqual([])
})
