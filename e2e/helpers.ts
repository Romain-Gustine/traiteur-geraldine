import { expect, type Page } from '@playwright/test'

export const BASE = `http://localhost:${5273 + Number(process.env.E2E_SHIFT ?? 0)}`
export const PASSWORD = 'Demo-2026!'
export const ACCOUNT = {
  admin: 'admin@demo.example.com',
  commercial: 'commercial@demo.example.com',
  rh: 'rh@demo.example.com',
  cuisine: 'cuisine@demo.example.com',
  maitre: 'maitrehotel@demo.example.com',
  chauffeur: 'chauffeur@demo.example.com',
  cuisinier: 'cuisinier@demo.example.com',
  serveur: 'serveur@demo.example.com',
  flexi: 'flexi@demo.example.com',
  facturation: 'facturation@demo.example.com',
  evenementiel: 'evenementiel@demo.example.com',
} as const

// Aucune erreur dans la console du navigateur : chaque page est surveillée, l'appelant vérifie `errors` en fin de test.
export function watchConsole(page: Page): { errors: string[] } {
  const state = { errors: [] as string[] }
  page.on('console', (m) => {
    // Un 401 sur /api/auth/me avant connexion est normal (session absente) : le navigateur le journalise lui-même.
    // Les blocages métier voulus (422 à « Valider la commande ») sont des réponses normales de l'API, que le navigateur journalise.
    if (m.type() === 'error' && !/401 \(Unauthorized\)|422 \(Unprocessable Entity\)/.test(m.text())) state.errors.push(`console: ${m.text()}`)
  })
  page.on('pageerror', (e) => state.errors.push(`pageerror: ${e.message}`))
  return state
}

// Le tutoriel d'accueil a son propre test : ailleurs, on le considère comme déjà proposé.
export const skipTutorial = (page: Page) => page.addInitScript(() => {
  if (!localStorage.getItem('traiteur-geraldine.preferences')) localStorage.setItem('traiteur-geraldine.preferences', JSON.stringify({ tutorielVu: true }))
})

export async function login(page: Page, email: string): Promise<void> {
  await skipTutorial(page)
  await page.goto('/login')
  await page.getByLabel('Adresse e-mail').fill(email)
  await page.getByLabel('Mot de passe').fill(PASSWORD)
  await page.getByRole('button', { name: 'Se connecter' }).click()
  await expect(page).not.toHaveURL(/\/login/)
  await expect(page.locator('main, [role="main"]').first()).toBeVisible()
}

export async function logout(page: Page): Promise<void> {
  const viewport = page.viewportSize()
  if (viewport && viewport.width < 768) await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('button', { name: 'Se déconnecter' }).click()
  await expect(page).toHaveURL(/\/login/)
}

// Date du jour à Bruxelles (AAAA-MM-JJ) et décalage en jours.
export const today = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels' }).format(new Date())
export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
export const isWeekend = (iso: string): boolean => [0, 6].includes(new Date(`${iso}T12:00:00Z`).getUTCDay())

// Premier jour ouvré entre J+4 et J+6 : moins de 7 jours (donc demande de modification), sans le week-end chargé de la démo.
export function nearWeekday(): string {
  for (const n of [4, 5, 6]) if (!isWeekend(addDays(today(), n))) return addDays(today(), n)
  return addDays(today(), 4)
}

export const FINANCIAL = /€|prix|montant|marge|TVA|price/i
