import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, request, test, type Page } from '@playwright/test'
import { ACCOUNT, BASE, PASSWORD, login, watchConsole } from './helpers'

// Chaque écran principal de chaque rôle, à 1440 px, 1280 × 720 (projecteur) et 390 px : pas d'erreur console, pas de débordement,
// pas de texte sous 15 px et, sur ordinateur, deux hauteurs d'écran au plus à l'ouverture. Captures dans docs/captures/ (sauf projecteur).

type Step = { name: string; path?: string; act?: (p: Page) => Promise<unknown>; heading: string | RegExp; long?: true }
const tab = (name: string | RegExp) => (p: Page) => p.getByRole('tab', { name }).click()

let ids: Record<'mariage' | 'jour' | 'devis' | 'demande' | 'commande' | 'cloture', string>
test.beforeAll(async () => {
  const ctx = await request.newContext({ baseURL: BASE })
  await ctx.post('/api/auth/login', { data: { email: ACCOUNT.admin, password: PASSWORD } })
  const events = (await (await ctx.get('/api/events')).json()) as { id: string; status: string; eventDate: string | null; serviceType: string | null; location: string | null }[]
  await ctx.post('/api/auth/login', { data: { email: ACCOUNT.evenementiel, password: PASSWORD } })
  const incident = ((await (await ctx.get('/api/reports')).json()) as { eventId: string; incidents: unknown[] }[]).find((r) => r.incidents.length > 0)!.eventId
  await ctx.dispose()
  const now = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels' }).format(new Date())
  const pick = (f: (e: (typeof events)[number]) => boolean) => events.find(f)!.id
  ids = {
    mariage: pick((e) => e.serviceType === 'mariage' && e.status === 'commande'),
    jour: pick((e) => e.eventDate === now && (e.location ?? '').includes('Fleurus')),
    devis: pick((e) => e.status === 'devis'),
    demande: pick((e) => e.status === 'demande'),
    commande: pick((e) => e.status === 'commande' && (e.eventDate ?? '') > now),
    cloture: incident,
  }
})

// E2E_COLORS=daltonien : même parcours avec les couleurs adaptées (captures dans test-results/daltonien).
const DALTONIEN = process.env.E2E_COLORS === 'daltonien'
const dossier = (id: keyof typeof ids, section?: string) => `/dossiers/${ids[id]}${section ? `?section=${section}` : ''}`

const LISTS: { role: string; account: string | null; steps: () => Step[] }[] = [
  { role: 'connexion', account: null, steps: () => [{ name: '00-connexion', path: '/login', heading: 'Traiteur Géraldine' }] },
  { role: 'administrateur (CEO)', account: ACCOUNT.admin, steps: () => [
    { name: '10-ceo-tableau-de-bord', path: '/tableau-de-bord', heading: 'Tableau de bord' },
    { name: '11-ceo-chiffre-d-affaires', path: '/chiffre-affaires', heading: /Tableau de bord|Chiffre/ },
    { name: '12-ceo-demandes-a-decider', path: '/modifications', heading: 'Demandes à décider' },
    { name: '13-ceo-departs', path: '/departs', heading: 'Départs' },
    { name: '14-ceo-dossier-devis', path: dossier('mariage', 'devis'), heading: 'Menu et prix' },
    { name: '15-ceo-dossier-rapport', path: dossier('cloture', 'rapport'), heading: 'Incidents' },
    { name: '16-ceo-dossier-historique', path: dossier('mariage', 'historique'), heading: 'Historique' },
    { name: '17-ceo-catalogue', path: '/catalogue', heading: 'Catalogue et prix' },
    { name: '18-ceo-reglages', path: '/reglages', heading: 'Réglages' },
    { name: '19-ceo-notifications', path: '/notifications', heading: 'Notifications' },
  ] },
  { role: 'commercial', account: ACCOUNT.commercial, steps: () => [
    { name: '20-commercial-dossiers', path: '/dossiers', heading: 'Dossiers' },
    { name: '21-commercial-origine-des-clients', act: tab('Origine des clients'), heading: 'Dossiers' },
    { name: '22-commercial-dossier-devis', path: dossier('devis'), heading: 'Menu et prix' },
    { name: '23-commercial-valider-la-commande', act: (p) => p.getByRole('button', { name: 'Valider la commande' }).click(), heading: 'Valider la commande' },
    { name: '24-commercial-modifier-la-commande', path: dossier('mariage', 'ressources'), act: (p) => p.getByRole('button', { name: 'Modifier la commande' }).click(), heading: 'Modifier la commande' },
    { name: '25-commercial-nouvelle-demande', path: '/dossiers/nouveau', heading: 'Nouvelle demande' },
    { name: '26-commercial-prospection', path: dossier('demande'), heading: 'Événement' },
    { name: '27-commercial-ressources', path: dossier('commande', 'ressources'), heading: /Besoins|Équipe|Ressources|Livraison/ },
  ] },
  { role: 'responsable événementiel', account: ACCOUNT.evenementiel, steps: () => [
    { name: '28-evenementiel-suivi', path: '/suivi', heading: 'Suivi des événements' },
    { name: '29-evenementiel-rapports', path: '/rapports', heading: 'Rapports d’événements' },
  ] },
  { role: 'rh et logistique', account: ACCOUNT.rh, steps: () => [
    { name: '30-rh-affectations', path: '/affectations', heading: 'Affectations' },
    { name: '31-rh-affecter-l-equipe', path: `/affectations/${ids.mariage}`, heading: /Déjà affectés/ },
    { name: '32-rh-planning-de-la-semaine', path: '/planning-semaine', heading: 'Planning de la semaine' },
    { name: '33-rh-heures-de-l-equipe', act: tab('Équipe et heures'), heading: 'Planning de la semaine' },
    { name: '34-rh-absences-a-valider', path: '/absences', heading: 'Absences à valider' },
    { name: '35-rh-incidents', path: '/rapports', heading: 'Incidents à suivre' },
    { name: '36-rh-materiel', path: '/materiel', heading: 'Matériel' },
  ] },
  { role: 'responsable cuisine', account: ACCOUNT.cuisine, steps: () => [
    { name: '40-cuisine-a-preparer', path: '/achats', heading: 'Production et achats' },
    { name: '41-cuisine-a-acheter', act: tab('À acheter'), heading: 'Production et achats' },
    { name: '42-cuisine-alertes', act: tab(/Alertes/), heading: 'Production et achats' },
    { name: '43-cuisine-stock', act: tab('Stock'), heading: 'Production et achats' },
    { name: '44-cuisine-recettes', act: tab('Recettes'), heading: 'Production et achats' },
    { name: '45-cuisine-catalogue', path: '/catalogue', heading: 'Catalogue et prix' },
    { name: '46-cuisine-plats-a-preparer', path: '/cuisine', heading: 'Plats à préparer' },
    { name: '47-cuisine-departs', path: '/departs', heading: 'Départs' },
  ] },
  { role: 'maître d’hôtel', account: ACCOUNT.maitre, steps: () => [
    { name: '50-maitre-hotel-mes-evenements', path: '/mes-evenements', heading: 'Mes événements' },
    { name: '51-maitre-hotel-fiche', path: `/fiche/${ids.jour}`, heading: 'Menu' },
    { name: '52-maitre-hotel-rapport', act: tab('Rapport'), heading: 'Rapport' },
  ] },
  { role: 'chauffeur', account: ACCOUNT.chauffeur, steps: () => [
    { name: '60-chauffeur-ma-tournee', path: '/planning', heading: 'Ma tournée du jour' },
    { name: '61-chauffeur-semaine', act: tab('Cette semaine'), heading: 'Mon planning' },
    { name: '62-chauffeur-mes-absences', path: '/mes-absences', heading: 'Mes absences' },
  ] },
  { role: 'serveur', account: ACCOUNT.serveur, steps: () => [
    { name: '63-serveur-mon-planning', path: '/planning', heading: 'Mon planning' },
    { name: '64-serveur-fiche', act: (p) => p.locator('a[href^="/fiche/"]').first().click(), heading: /./ },
  ] },
  { role: 'cuisinier', account: ACCOUNT.cuisinier, steps: () => [
    { name: '65-cuisinier-plats-a-preparer', path: '/', heading: 'Plats à préparer' },
  ] },
  { role: 'flexi-job', account: ACCOUNT.flexi, steps: () => [
    { name: '66-flexi-demain-en-cuisine', path: '/planning', act: tab('Demain'), heading: 'Mon planning' },
    { name: '67-flexi-mes-disponibilites', path: '/mes-absences', heading: 'Mes disponibilités' },
  ] },
  { role: 'facturation', account: ACCOUNT.facturation, steps: () => [
    { name: '70-facturation-a-facturer', path: '/a-facturer', heading: 'Facturation' },
    { name: '71-facturation-facture', act: (p) => p.locator('a[href^="/factures/"]').first().click(), heading: /^Facture FA-/ },
  ] },
]

// Plus petit texte réellement affiché (15 px au minimum) et débordement horizontal de la page.
const measure = (page: Page) => page.evaluate(() => {
  const small: string[] = []
  for (const el of document.querySelectorAll<HTMLElement>('body *')) {
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())
    if (own && el.offsetParent && parseFloat(getComputedStyle(el).fontSize) < 15) small.push(el.textContent!.trim().slice(0, 40))
  }
  // Contraste WCAG AA de chaque texte affiché, sur le premier fond opaque trouvé derrière lui.
  const rgba = (c: string) => { const m = c.match(/[\d.]+/g)!.map(Number); return [m[0], m[1], m[2], m[3] ?? 1] }
  const lum = (c: number[]) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
  const pale: string[] = []
  for (const el of document.querySelectorAll<HTMLElement>('body *')) {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) || !el.checkVisibility({ opacityProperty: true }) || el.closest('.sr-only, :disabled, option')) continue
    let faded = false
    let bg: HTMLElement | null = el
    for (let p: HTMLElement | null = el; p; p = p.parentElement) if (Number(getComputedStyle(p).opacity) < 1) faded = true
    while (bg && rgba(getComputedStyle(bg).backgroundColor)[3] < 1) bg = bg.parentElement
    if (faded || !bg) continue
    const s = getComputedStyle(el)
    const [a, b] = [lum(rgba(s.color).slice(0, 3)), lum(rgba(getComputedStyle(bg).backgroundColor).slice(0, 3))].sort((x, y) => y - x)
    const ratio = (a + 0.05) / (b + 0.05)
    const large = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && Number(s.fontWeight) >= 700)
    if (ratio < (large ? 3 : 4.5)) pale.push(`${el.textContent!.trim().slice(0, 30)} ${ratio.toFixed(1)}`)
  }
  const d = document.documentElement
  return { small, pale, overflow: d.scrollWidth - d.clientWidth, screens: d.scrollHeight / d.clientHeight }
})

for (const list of LISTS) {
  test(list.role, async ({ page }, info) => {
    const c = watchConsole(page)
    const project = info.project.name
    if (DALTONIEN) await page.addInitScript(() => localStorage.setItem('traiteur-geraldine.preferences', JSON.stringify({ tutorielVu: true, daltonien: true })))
    if (list.account) await login(page, list.account)
    const problems: string[] = []
    for (const s of list.steps()) {
      if (s.path) await page.goto(s.path)
      await page.waitForLoadState('networkidle')
      if (s.act) await s.act(page)
      await page.waitForLoadState('networkidle')
      await expect(page.getByRole('heading', { name: s.heading }).first(), s.name).toBeVisible()
      await expect(page.getByText('Chargement…'), s.name).toHaveCount(0)
      await page.waitForTimeout(200) // fin des transitions de couleur
      const m = await measure(page)
      if (m.overflow > 1) problems.push(`${s.name} : débordement de ${m.overflow} px`)
      if (m.small.length > 0) problems.push(`${s.name} : texte sous 15 px (${m.small[0]})`)
      if (m.pale.length > 0) problems.push(`${s.name} : contraste insuffisant (${m.pale[0]})`)
      if (project !== 'mobile' && !s.long && m.screens > (project === 'desktop' ? 2.05 : 2.6)) problems.push(`${s.name} : ${m.screens.toFixed(1)} hauteurs d’écran`)
      const dir = DALTONIEN ? join('test-results', 'daltonien', project) : project === 'projecteur' ? join('test-results', 'projecteur') : join('docs', 'captures', project)
      mkdirSync(dir, { recursive: true })
      await expect(page.getByText(/^(Chargement|Contrôle en cours)…$/)).toHaveCount(0)
      await page.screenshot({ path: join(dir, `${s.name}.png`), fullPage: true })
    }
    expect(problems).toEqual([])
    expect(c.errors).toEqual([])
  })
}
