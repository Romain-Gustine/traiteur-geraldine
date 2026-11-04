import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { ACCOUNT, login, watchConsole } from './helpers'

// Captures d'écran de chaque écran principal, en version ordinateur et mobile (docs/captures/<format>/…).
// Chaque écran est aussi contrôlé : pas d'erreur dans la console, pas de débordement horizontal de la page.

const shot = async (page: Page, project: string, name: string) => {
  const dir = join('docs', 'captures', project)
  mkdirSync(dir, { recursive: true })
  await page.waitForLoadState('networkidle')
  await page.screenshot({ path: join(dir, `${name}.png`), fullPage: true })
  // Aucun défilement horizontal de la page entière (les tableaux défilent dans leur propre cadre).
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, `${name} : débordement horizontal de ${overflow}px`).toBeLessThanOrEqual(1)
}

test('connexion', async ({ page }, info) => {
  const c = watchConsole(page)
  await page.goto('/login')
  await expect(page.getByRole('heading', { name: 'Traiteur Géraldine' })).toBeVisible()
  await shot(page, info.project.name, '00-connexion')
  expect(c.errors).toEqual([])
})

test('administrateur (CEO)', async ({ page }, info) => {
  const c = watchConsole(page)
  const p = info.project.name
  await login(page, ACCOUNT.admin)
  await expect(page).toHaveURL(/tableau-de-bord/)
  await expect(page.getByRole('heading', { name: 'Tableau de bord' })).toBeVisible()
  await expect(page.getByText('Événements cette semaine')).toBeVisible()
  await shot(page, p, '10-admin-tableau-de-bord')
  await page.goto('/dossiers')
  await expect(page.getByRole('heading', { name: 'Dossiers' })).toBeVisible()
  await shot(page, p, '11-admin-dossiers')
  await page.getByRole('link', { name: /EV-\d{4}-\d{4}/ }).first().click()
  await shot(page, p, '12-admin-dossier')
  await page.goto('/modifications')
  await shot(page, p, '13-admin-demandes-de-modification')
  await page.goto('/catalogue')
  await expect(page.getByRole('heading', { name: 'Catalogue et prix' })).toBeVisible()
  await shot(page, p, '14-admin-catalogue')
  await page.goto('/notifications')
  await shot(page, p, '15-admin-notifications')
  expect(c.errors).toEqual([])
})

test('commercial', async ({ page }, info) => {
  const c = watchConsole(page)
  const p = info.project.name
  await login(page, ACCOUNT.commercial)
  await expect(page).toHaveURL(/dossiers/)
  await expect(page.getByRole('heading', { name: 'Dossiers' })).toBeVisible()
  await shot(page, p, '20-commercial-dossiers')
  await page.getByLabel('Statut').selectOption('devis')
  await page.getByRole('link', { name: /EV-\d{4}-\d{4}/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Devis', exact: true })).toBeVisible()
  await shot(page, p, '21-commercial-devis-et-validation')
  await page.goto('/dossiers/nouveau')
  await shot(page, p, '22-commercial-nouvelle-demande')
  expect(c.errors).toEqual([])
})

test('rh et logistique', async ({ page }, info) => {
  const c = watchConsole(page)
  const p = info.project.name
  await login(page, ACCOUNT.rh)
  await expect(page).toHaveURL(/affectations/)
  await expect(page.getByRole('heading', { name: 'Affectations' })).toBeVisible()
  await shot(page, p, '30-rh-affectations')
  await page.getByRole('link', { name: /À compléter/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Couverture du besoin' })).toBeVisible()
  await shot(page, p, '31-rh-affecter-personnel-et-vehicules')
  await page.goto('/planning-semaine')
  await expect(page.getByRole('heading', { name: 'Planning de la semaine' })).toBeVisible()
  await shot(page, p, '32-rh-planning-de-la-semaine')
  await page.goto('/absences')
  await expect(page.getByRole('heading', { name: 'Absences à valider' })).toBeVisible()
  await shot(page, p, '33-rh-absences-a-valider')
  expect(c.errors).toEqual([])
})

test('responsable cuisine', async ({ page }, info) => {
  const c = watchConsole(page)
  const p = info.project.name
  await login(page, ACCOUNT.cuisine)
  await expect(page).toHaveURL(/achats/)
  await expect(page.getByText('Calcul impossible')).toBeVisible()
  await shot(page, p, '40-cuisine-production-et-achats')
  await page.getByRole('tab', { name: 'Fiches recettes' }).click()
  await shot(page, p, '41-cuisine-fiches-recettes')
  await page.getByRole('tab', { name: 'Stock' }).click()
  await shot(page, p, '42-cuisine-stock')
  await page.goto('/catalogue')
  await shot(page, p, '43-cuisine-catalogue')
  expect(c.errors).toEqual([])
})

test('maître d’hôtel', async ({ page }, info) => {
  const c = watchConsole(page)
  const p = info.project.name
  await login(page, ACCOUNT.maitre)
  await expect(page).toHaveURL(/mes-evenements/)
  await expect(page.getByRole('heading', { name: 'Mes événements' })).toBeVisible()
  await shot(page, p, '50-maitre-hotel-mes-evenements')
  await page.getByRole('tab', { name: 'À venir' }).click()
  await page.getByRole('link', { name: /Mariage/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Menu' })).toBeVisible()
  await shot(page, p, '51-maitre-hotel-fiche-evenement')
  expect(c.errors).toEqual([])
})

test('employé de terrain (chauffeur)', async ({ page }, info) => {
  const c = watchConsole(page)
  const p = info.project.name
  await login(page, ACCOUNT.chauffeur)
  await expect(page).toHaveURL(/planning/)
  await expect(page.getByRole('heading', { name: 'Mon planning' })).toBeVisible()
  await shot(page, p, '60-terrain-mon-planning')
  await page.getByRole('link', { name: /Fleurus/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Menu' })).toBeVisible()
  await shot(page, p, '61-terrain-fiche-simplifiee')
  await page.goto('/mes-absences')
  await shot(page, p, '62-terrain-mes-absences')
  expect(c.errors).toEqual([])
})

test('facturation', async ({ page }, info) => {
  const c = watchConsole(page)
  const p = info.project.name
  await login(page, ACCOUNT.facturation)
  await expect(page).toHaveURL(/a-facturer/)
  await expect(page.getByRole('heading', { name: 'À facturer', exact: true })).toBeVisible()
  await shot(page, p, '70-facturation-a-facturer')
  await page.getByRole('link', { name: /Rapport/ }).first().click().catch(() => undefined)
  await page.goto('/a-facturer')
  await page.locator('a[href^="/factures/"]').first().click()
  await expect(page.getByText('Total TTC')).toBeVisible()
  await shot(page, p, '71-facturation-facture')
  await page.goto('/rapports')
  await shot(page, p, '72-facturation-rapports')
  expect(c.errors).toEqual([])
})
