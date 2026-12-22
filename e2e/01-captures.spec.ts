import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, request, test, type Page } from '@playwright/test'
import { ACCOUNT, BASE, PASSWORD, login, watchConsole } from './helpers'

// Chaque écran principal de chaque rôle, à 1440 px, 1280 × 720 (projecteur) et 390 px : pas d'erreur console, pas de débordement,
// pas de texte sous 15 px et, sur ordinateur, deux hauteurs d'écran au plus à l'ouverture. Captures dans docs/captures/ (sauf projecteur).

type Step = { name: string; path?: string; act?: (p: Page) => Promise<unknown>; heading: string | RegExp; long?: true }
const tab = (name: string | RegExp) => (p: Page) => p.getByRole('tab', { name }).click()

let ids: Record<'mariage' | 'jour' | 'devis' | 'demande' | 'commande', string>
test.beforeAll(async () => {
  const ctx = await request.newContext({ baseURL: BASE })
  await ctx.post('/api/auth/login', { data: { email: ACCOUNT.admin, password: PASSWORD } })
  const events = (await (await ctx.get('/api/events')).json()) as { id: string; status: string; eventDate: string | null; serviceType: string | null; location: string | null }[]
  await ctx.dispose()
  const now = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels' }).format(new Date())
  const pick = (f: (e: (typeof events)[number]) => boolean) => events.find(f)!.id
  ids = {
    mariage: pick((e) => e.serviceType === 'mariage' && e.status === 'commande'),
    jour: pick((e) => e.eventDate === now && (e.location ?? '').includes('Fleurus')),
    devis: pick((e) => e.status === 'devis'),
    demande: pick((e) => e.status === 'demande'),
    commande: pick((e) => e.status === 'commande' && (e.eventDate ?? '') > now),
  }
})

const LISTS: { role: string; account: string | null; steps: () => Step[] }[] = [
  { role: 'connexion', account: null, steps: () => [{ name: '00-connexion', path: '/login', heading: 'Traiteur Géraldine' }] },
  { role: 'administrateur (CEO)', account: ACCOUNT.admin, steps: () => [
    { name: '10-ceo-tableau-de-bord', path: '/tableau-de-bord', heading: 'Tableau de bord' },
    { name: '11-ceo-chiffre-d-affaires', path: '/chiffre-affaires', heading: /Tableau de bord|Chiffre/ },
    { name: '12-ceo-demandes-a-decider', path: '/modifications', heading: 'Demandes à décider' },
    { name: '13-ceo-dossiers', path: '/dossiers', heading: 'Dossiers' },
    { name: '14-ceo-dossier-finances', path: `/dossiers/${ids.mariage}?section=finances`, heading: 'Marge (visible du CEO seulement)' },
    { name: '15-ceo-dossier-materiel', path: `/dossiers/${ids.jour}?section=materiel`, heading: 'Livraison' },
    { name: '16-ceo-dossier-historique', path: `/dossiers/${ids.mariage}?section=historique`, heading: 'Historique' },
    { name: '17-ceo-catalogue', path: '/catalogue', heading: 'Catalogue et prix' },
    { name: '18-ceo-reglages', path: '/reglages', heading: 'Réglages' },
    { name: '19-ceo-notifications', path: '/notifications', heading: 'Notifications' },
  ] },
  { role: 'commercial', account: ACCOUNT.commercial, steps: () => [
    { name: '20-commercial-dossiers', path: '/dossiers', heading: 'Dossiers' },
    { name: '21-commercial-dossier-menu', path: `/dossiers/${ids.devis}`, heading: 'Menu' },
    { name: '22-commercial-dossier-finances', path: `/dossiers/${ids.devis}?section=finances`, heading: 'Suivi du devis' },
    { name: '23-commercial-valider-la-commande', act: (p) => p.getByRole('button', { name: 'Valider la commande' }).click(), heading: 'Valider la commande' },
    { name: '24-commercial-modifier-la-commande', path: `/dossiers/${ids.mariage}`, act: async (p) => { await p.getByRole('button', { name: 'Modifier la commande' }).click(); await p.getByRole('button', { name: 'Matériel en plus' }).click() }, heading: 'Modifier la commande' },
    { name: '25-commercial-nouvelle-demande', path: '/dossiers/nouveau', heading: 'Nouvelle demande' },
    { name: '26-commercial-demande-a-completer', path: `/dossiers/${ids.demande}`, heading: 'Client et événement' },
  ] },
  { role: 'responsable événementiel', account: ACCOUNT.evenementiel, steps: () => [
    { name: '27-evenementiel-suivi', path: '/suivi', heading: 'Suivi des événements' },
    { name: '28-evenementiel-fiche', path: `/fiche/${ids.commande}`, heading: /Personnel|Véhicules|Cuisine|Menu/ },
    { name: '29-evenementiel-demandes', path: '/modifications', heading: 'Demandes à décider' },
  ] },
  { role: 'rh et logistique', account: ACCOUNT.rh, steps: () => [
    { name: '30-rh-affectations', path: '/affectations', heading: 'Affectations' },
    { name: '31-rh-affecter-l-equipe', path: `/affectations/${ids.mariage}`, heading: /Déjà affectés/ },
    { name: '32-rh-planning-de-la-semaine', path: '/planning-semaine', heading: 'Planning de la semaine' },
    { name: '33-rh-absences-a-valider', path: '/absences', heading: 'Absences à valider' },
    { name: '34-rh-fiche-proposition', path: `/fiche/${ids.commande}`, heading: /Personnel|Véhicules/ },
    { name: '35-rh-rapports', path: '/rapports', heading: 'Rapports d’événements' },
  ] },
  { role: 'responsable cuisine', account: ACCOUNT.cuisine, steps: () => [
    { name: '40-cuisine-a-preparer', path: '/achats', heading: 'Production et achats' },
    { name: '41-cuisine-a-acheter', act: tab('À acheter'), heading: 'Production et achats' },
    { name: '42-cuisine-alertes', act: tab(/Alertes/), heading: 'Production et achats' },
    { name: '43-cuisine-stock', act: tab('Stock'), heading: 'Production et achats' },
    { name: '44-cuisine-recettes', act: tab('Recettes'), heading: 'Production et achats' },
    { name: '45-cuisine-catalogue', path: '/catalogue', heading: 'Catalogue et prix' },
    { name: '46-cuisine-tablette', path: '/cuisine/tablette', heading: 'Production du jour', long: true },
    { name: '47-cuisine-suivi', path: '/suivi', heading: 'Suivi des événements' },
  ] },
  { role: 'maître d’hôtel', account: ACCOUNT.maitre, steps: () => [
    { name: '50-maitre-hotel-mes-evenements', path: '/mes-evenements', heading: 'Mes événements' },
    { name: '51-maitre-hotel-fiche', act: async (p) => { await tab('À venir')(p); await p.getByRole('link', { name: /Mariage/ }).first().click() }, heading: 'Menu' },
  ] },
  { role: 'chauffeur', account: ACCOUNT.chauffeur, steps: () => [
    { name: '60-chauffeur-ma-tournee', path: '/planning', heading: 'Ma tournée du jour', long: true },
    { name: '61-chauffeur-fiche', path: `/fiche/${ids.jour}`, heading: /Livraison|Buffet/ },
    { name: '62-chauffeur-mes-absences', path: '/mes-absences', heading: 'Mes absences' },
  ] },
  { role: 'serveur', account: ACCOUNT.serveur, steps: () => [
    { name: '63-serveur-mon-planning', path: '/planning', heading: 'Mon planning' },
    { name: '64-serveur-semaine', act: tab('Cette semaine'), heading: 'Mon planning' },
  ] },
  { role: 'cuisinier', account: ACCOUNT.cuisinier, steps: () => [
    { name: '65-cuisinier-mon-planning', path: '/planning', heading: 'Mon planning' },
    { name: '66-cuisinier-tablette', path: '/cuisine/tablette', heading: 'Production du jour', long: true },
  ] },
  { role: 'flexi-job', account: ACCOUNT.flexi, steps: () => [
    { name: '67-flexi-mon-planning', path: '/planning', heading: 'Mon planning' },
    { name: '68-flexi-mes-disponibilites', path: '/mes-absences', heading: 'Mes disponibilités' },
  ] },
  { role: 'facturation', account: ACCOUNT.facturation, steps: () => [
    { name: '70-facturation-a-facturer', path: '/a-facturer', heading: 'Facturation' },
    { name: '71-facturation-facture', act: (p) => p.locator('a[href^="/factures/"]').first().click(), heading: 'Facture à émettre' },
    { name: '72-facturation-rapports', path: '/rapports', heading: 'Rapports d’événements' },
  ] },
]

// Plus petit texte réellement affiché (15 px au minimum) et débordement horizontal de la page.
const measure = (page: Page) => page.evaluate(() => {
  const small: string[] = []
  for (const el of document.querySelectorAll<HTMLElement>('body *')) {
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())
    if (own && el.offsetParent && parseFloat(getComputedStyle(el).fontSize) < 15) small.push(el.textContent!.trim().slice(0, 40))
  }
  const d = document.documentElement
  return { small, overflow: d.scrollWidth - d.clientWidth, screens: d.scrollHeight / d.clientHeight }
})

for (const list of LISTS) {
  test(list.role, async ({ page }, info) => {
    const c = watchConsole(page)
    const project = info.project.name
    if (list.account) await login(page, list.account)
    const problems: string[] = []
    for (const s of list.steps()) {
      if (s.path) await page.goto(s.path)
      await page.waitForLoadState('networkidle')
      if (s.act) await s.act(page)
      await page.waitForLoadState('networkidle')
      await expect(page.getByRole('heading', { name: s.heading }).first(), s.name).toBeVisible()
      await expect(page.getByText('Chargement…'), s.name).toHaveCount(0)
      const m = await measure(page)
      if (m.overflow > 1) problems.push(`${s.name} : débordement de ${m.overflow} px`)
      if (m.small.length > 0) problems.push(`${s.name} : texte sous 15 px (${m.small[0]})`)
      if (project === 'desktop' && !s.long && m.screens > 2.05) problems.push(`${s.name} : ${m.screens.toFixed(1)} hauteurs d’écran`)
      const dir = project === 'projecteur' ? join('test-results', 'projecteur') : join('docs', 'captures', project)
      mkdirSync(dir, { recursive: true })
      await expect(page.getByText(/^(Chargement|Contrôle en cours)…$/)).toHaveCount(0)
      await page.screenshot({ path: join(dir, `${s.name}.png`), fullPage: true })
    }
    expect(problems).toEqual([])
    expect(c.errors).toEqual([])
  })
}
