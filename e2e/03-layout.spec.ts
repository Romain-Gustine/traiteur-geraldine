import { expect, request, test, type Page } from '@playwright/test'
import { canAccessPath, modulesForRole, ROLES, type FieldSubtype, type Role } from '../src/domain/roles'
import { ACCOUNT, BASE, PASSWORD, login } from './helpers'

// Barre latérale et menu mobile : « Changer de rôle » et « Se déconnecter » sont visibles sur CHAQUE page de CHAQUE rôle.
// Desktop 1440×900 : visibles sans défiler (barre fixe pleine hauteur). Mobile 390×844 : accessibles via le menu.
// Instance séparée (ports 5273 et 3101, base temporaire) : l'environnement de l'utilisateur n'est pas touché.

const DESKTOP = { width: 1440, height: 900 }
const MOBILE = { width: 390, height: 844 }

const ACCOUNT_OF: Record<Role, string> = {
  admin_ceo: ACCOUNT.admin,
  commercial: ACCOUNT.commercial,
  rh_logistique: ACCOUNT.rh,
  responsable_cuisine: ACCOUNT.cuisine,
  maitre_hotel: ACCOUNT.maitre,
  employe_terrain: ACCOUNT.chauffeur,
  facturation: ACCOUNT.facturation,
  responsable_evenementiel: ACCOUNT.evenementiel,
}

const SUBTYPE: Partial<Record<Role, FieldSubtype>> = { employe_terrain: 'chauffeur' }

// Pages de détail (identifiants réels de la base de test), pour couvrir aussi les écrans longs : dossier, facture, bon de commande…
async function detailPaths(): Promise<string[]> {
  const ctx = await request.newContext({ baseURL: BASE })
  await ctx.post('/api/auth/login', { data: { email: ACCOUNT.admin, password: PASSWORD } })
  const events = (await (await ctx.get('/api/events')).json()) as { id: string }[]
  const orders = await ctx.get('/api/purchasing/orders')
  const orderList = orders.ok() ? ((await orders.json()) as { id: string }[]) : []
  await ctx.dispose()
  const e = events[0].id
  return ['/dossiers/nouveau', `/dossiers/${e}`, `/fiche/${e}`, `/affectations/${e}`, `/factures/${e}`, ...(orderList[0] ? [`/achats/bons/${orderList[0].id}`] : [])]
}

const controls = (page: Page) => [page.getByRole('button', { name: 'Changer de rôle' }), page.getByRole('button', { name: 'Se déconnecter' })]
const inScreen = async (page: Page) => {
  for (const c of controls(page)) {
    await expect(c).toBeVisible()
    await expect(c).toBeInViewport({ ratio: 1 })
  }
}
// Section 1 : toutes les entrées du menu sont visibles sans défiler, jusqu'à 720 px de haut.
const wholeMenu = async (page: Page) => {
  for (const [width, height] of [[1440, 900], [1366, 768], [1280, 720]]) {
    await page.setViewportSize({ width, height })
    for (const link of await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('link').all()) await expect(link, `${width} × ${height}`).toBeInViewport({ ratio: 1 })
    const hidden = await page.getByRole('navigation', { name: 'Navigation principale' }).evaluate((n) => n.parentElement!.scrollHeight - n.parentElement!.clientHeight)
    expect(hidden, `${width} × ${height} : menu coupé de ${hidden} px`).toBeLessThanOrEqual(0)
    await inScreen(page)
  }
}
const settle = async (page: Page) => {
  await expect(page.locator('main')).toBeVisible()
  await page.waitForLoadState('networkidle')
}

for (const role of ROLES) {
  test(`${role} : « Changer de rôle » et « Se déconnecter » visibles sur chaque page (1440×900 et 390×844)`, async ({ page }) => {
    const paths = [...new Set([...modulesForRole(role, SUBTYPE[role]).map((m) => m.path), '/notifications', ...(await detailPaths()).filter((p) => canAccessPath(role, p, SUBTYPE[role]))])]
    await login(page, ACCOUNT_OF[role])

    await wholeMenu(page)
    // Desktop : sans défiler, en haut de page comme tout en bas (la barre est fixe).
    await page.setViewportSize(DESKTOP)
    for (const path of paths) {
      await test.step(`desktop ${path}`, async () => {
        await page.goto(path)
        await settle(page)
        await inScreen(page)
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
        await inScreen(page)
        await page.evaluate(() => window.scrollTo(0, 0))
      })
    }

    // Mobile : les deux contrôles sont dans le menu, en bas, entièrement à l'écran ; l'en-tête reste accessible en bas de page.
    await page.setViewportSize(MOBILE)
    for (const path of paths) {
      await test.step(`mobile ${path}`, async () => {
        await page.goto(path)
        await settle(page)
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
        await page.getByRole('button', { name: 'Menu', exact: true }).click()
        await inScreen(page)
        await page.getByRole('button', { name: 'Fermer', exact: true }).click()
      })
    }
  })
}

test('changer de rôle : on reste sur la page si elle est autorisée, sinon accueil du rôle ; toast et vraie session', async ({ page }) => {
  await page.setViewportSize(DESKTOP)
  await login(page, ACCOUNT.commercial)
  await page.goto('/dossiers')

  // Page autorisée pour le nouveau rôle : on y reste.
  await page.getByRole('button', { name: 'Changer de rôle' }).click()
  await expect(page.getByRole('menuitemradio', { name: 'Commercial — Sophie' })).toHaveAttribute('aria-checked', 'true')
  await page.getByRole('menuitemradio', { name: 'Administrateur (CEO) — Marc' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Vous êtes maintenant connecté en tant que Administrateur (CEO) — Marc' })).toBeVisible()
  await expect(page).toHaveURL(/\/dossiers$/)

  // Page interdite au nouveau rôle : accueil du rôle, et l'API applique ses droits (403 sur les dossiers).
  await page.getByRole('button', { name: 'Changer de rôle' }).click()
  await page.getByRole('menuitemradio', { name: 'Chauffeur — Luc' }).click()
  await expect(page).toHaveURL(/\/planning$/)
  await expect(page.getByRole('status').filter({ hasText: 'Vous êtes maintenant connecté en tant que Chauffeur — Luc' })).toBeVisible()
  expect((await page.request.get('/api/events')).status()).toBe(403)

  await page.getByRole('button', { name: 'Changer de rôle' }).click()
  await page.getByRole('menuitemradio', { name: 'Administrateur (CEO) — Marc' }).click()
  await expect(page).toHaveURL(/\/tableau-de-bord$|\/planning$/)
  expect((await page.request.get('/api/events')).status()).toBe(200)
})

test('changer de rôle sur mobile : depuis le menu, sans passer par la connexion', async ({ page }) => {
  await page.setViewportSize(MOBILE)
  await login(page, ACCOUNT.admin)
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await page.getByRole('button', { name: 'Changer de rôle' }).click()
  await page.getByRole('menuitemradio', { name: 'Facturation — Anne' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Vous êtes maintenant connecté en tant que Facturation — Anne' })).toBeVisible()
  await expect(page).not.toHaveURL(/\/login/)
  expect((await page.request.get('/api/auth/me').then((r) => r.json())).role).toBe('facturation')
})
