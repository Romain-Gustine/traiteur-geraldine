// Rôles et accès aux modules. Les règles de sécurité réelles sont dans l'API (server/auth.ts : requireRole) ;
// ce fichier ne sert qu'à construire la navigation et à protéger les routes côté interface.

export const ROLES = [
  'admin_ceo',
  'commercial',
  'rh_logistique',
  'responsable_cuisine',
  'maitre_hotel',
  'employe_terrain',
  'facturation',
  'responsable_evenementiel',
] as const
export type Role = (typeof ROLES)[number]

export const FIELD_SUBTYPES = ['chauffeur', 'cuisinier', 'serveur', 'flexi_job'] as const
export type FieldSubtype = (typeof FIELD_SUBTYPES)[number]

export const ROLE_LABELS: Record<Role, string> = {
  admin_ceo: 'Administrateur (CEO)',
  commercial: 'Commercial',
  rh_logistique: 'RH et logistique',
  responsable_cuisine: 'Responsable cuisine',
  maitre_hotel: 'Maître d’hôtel',
  employe_terrain: 'Employé de terrain',
  facturation: 'Facturation',
  responsable_evenementiel: 'Responsable événementiel',
}

export const FIELD_SUBTYPE_LABELS: Record<FieldSubtype, string> = {
  chauffeur: 'Chauffeur',
  cuisinier: 'Cuisinier',
  serveur: 'Serveur',
  flexi_job: 'Flexi-job',
}

export type ModuleId =
  | 'dossiers' | 'catalogue' | 'styleguide' | 'tableau_de_bord' | 'chiffre_affaires' | 'affectations' | 'planning_semaine' | 'planning'
  | 'mes_evenements' | 'fiche_evenement' | 'modifications' | 'a_facturer' | 'mes_absences' | 'absences_rh' | 'rapports' | 'achats'
  | 'cuisine' | 'suivi' | 'reglages' | 'departs' | 'materiel'

// Sections du menu, dans l'ordre d'affichage.
export const SECTIONS = ['pilotage', 'commercial', 'equipes', 'cuisine', 'administration'] as const
export type SectionId = (typeof SECTIONS)[number]
export const SECTION_LABELS: Record<SectionId, string> = { pilotage: 'Pilotage', commercial: 'Commercial', equipes: 'Équipes', cuisine: 'Cuisine', administration: 'Administration' }

export type AppModule = {
  id: ModuleId
  label: string
  path: string
  section: SectionId
  roles: readonly Role[]
  hiddenSubtypes?: readonly FieldSubtype[] // accessible par un lien, mais absent du menu de ce métier
  subtypes?: readonly FieldSubtype[] // employés de terrain : limité à certains métiers
  hiddenFor?: readonly Role[] | 'tous' // accessible, mais absent du menu (on y arrive par un lien ou un onglet)
  subPaths?: readonly string[] // autres préfixes d'URL qui dépendent du même module (ex. /factures/:id pour « À facturer »)
}

const INTERNAL: readonly Role[] = ROLES

export const MODULES: readonly AppModule[] = [
  { id: 'tableau_de_bord', label: 'Tableau de bord', path: '/tableau-de-bord', section: 'pilotage', roles: ['admin_ceo'] }, // US10
  { id: 'chiffre_affaires', label: 'Chiffre d’affaires', path: '/chiffre-affaires', section: 'pilotage', roles: ['admin_ceo'], hiddenFor: 'tous' }, // détail, ouvert depuis le tableau de bord
  { id: 'suivi', label: 'Suivi des événements', path: '/suivi', section: 'pilotage', roles: ['responsable_evenementiel', 'admin_ceo'], hiddenFor: ['admin_ceo'] }, // 6.5
  { id: 'departs', label: 'Départs du jour', path: '/departs', section: 'pilotage', roles: ['admin_ceo', 'responsable_evenementiel', 'responsable_cuisine', 'rh_logistique'] }, // 6.8
  { id: 'modifications', label: 'Demandes à décider', path: '/modifications', section: 'pilotage', roles: ['admin_ceo'] }, // US6, 6.3
  { id: 'dossiers', label: 'Dossiers', path: '/dossiers', section: 'commercial', roles: ['admin_ceo', 'commercial'] }, // US12
  { id: 'catalogue', label: 'Catalogue et prix', path: '/catalogue', section: 'commercial', roles: ['admin_ceo', 'responsable_cuisine'] }, // US4B
  { id: 'a_facturer', label: 'Facturation', path: '/a-facturer', section: 'commercial', roles: ['admin_ceo', 'facturation'], subPaths: ['/factures'] }, // US8
  { id: 'rapports', label: 'Rapports d’événements', path: '/rapports', section: 'pilotage', roles: ['admin_ceo', 'responsable_evenementiel', 'maitre_hotel', 'rh_logistique'] }, // US2, 6.5 : jamais le commercial
  { id: 'planning', label: 'Mon planning', path: '/planning', section: 'equipes', roles: ['employe_terrain'], hiddenSubtypes: ['cuisinier'] }, // US5
  { id: 'mes_evenements', label: 'Mes événements', path: '/mes-evenements', section: 'equipes', roles: ['maitre_hotel'] }, // US1, US5
  { id: 'affectations', label: 'Affectations', path: '/affectations', section: 'equipes', roles: ['admin_ceo', 'rh_logistique'] }, // US7
  { id: 'planning_semaine', label: 'Planning de la semaine', path: '/planning-semaine', section: 'equipes', roles: ['admin_ceo', 'rh_logistique'], hiddenFor: ['admin_ceo'] }, // US7
  { id: 'absences_rh', label: 'Absences à valider', path: '/absences', section: 'equipes', roles: ['admin_ceo', 'rh_logistique'] }, // US3
  { id: 'materiel', label: 'Matériel', path: '/materiel', section: 'equipes', roles: ['admin_ceo', 'rh_logistique'], hiddenFor: ['admin_ceo'] }, // 6.8 (CEO : lien depuis « Départs du jour »)
  { id: 'mes_absences', label: 'Mes absences', path: '/mes-absences', section: 'equipes', roles: INTERNAL, hiddenFor: ['admin_ceo'] }, // US3 (CEO : lien depuis « Absences à valider »)
  { id: 'cuisine', label: 'Plats à préparer', path: '/cuisine', section: 'cuisine', roles: ['admin_ceo', 'responsable_cuisine', 'responsable_evenementiel', 'employe_terrain'], subtypes: ['cuisinier', 'flexi_job'], hiddenSubtypes: ['flexi_job'] }, // 6.1
  { id: 'achats', label: 'Production et achats', path: '/achats', section: 'cuisine', roles: ['admin_ceo', 'responsable_cuisine'] }, // US9
  { id: 'reglages', label: 'Réglages', path: '/reglages', section: 'administration', roles: ['admin_ceo'] }, // 6.3
  { id: 'fiche_evenement', label: 'Fiche événement', path: '/fiche', section: 'equipes', roles: INTERNAL, subtypes: ['serveur', 'flexi_job'], hiddenFor: 'tous' }, // US1 ; ni cuisinier (6.1) ni chauffeur (6.6)
  { id: 'styleguide', label: 'Guide de style', path: '/styleguide', section: 'administration', roles: ['admin_ceo'], hiddenFor: 'tous' },
]

const allowed = (m: AppModule, role: Role, subtype?: FieldSubtype | null): boolean =>
  m.roles.includes(role) && !(role === 'employe_terrain' && m.subtypes && !(subtype && m.subtypes.includes(subtype)))

// Modules du menu : autorisés pour le rôle et non masqués.
export function modulesForRole(role: Role, subtype?: FieldSubtype | null): AppModule[] {
  return MODULES.filter((m) => allowed(m, role, subtype) && m.hiddenFor !== 'tous' && !m.hiddenFor?.includes(role) && !(subtype && m.hiddenSubtypes?.includes(subtype)))
}

export function canAccessModule(role: Role, id: ModuleId, subtype?: FieldSubtype | null): boolean {
  return MODULES.some((m) => m.id === id && allowed(m, role, subtype))
}

// Accueil de chaque rôle : l'écran qui mène à l'essentiel en 1 clic (ou 0).
const HOME_MODULE: Record<Role, ModuleId> = {
  admin_ceo: 'tableau_de_bord',
  commercial: 'dossiers',
  rh_logistique: 'affectations',
  responsable_cuisine: 'achats',
  maitre_hotel: 'mes_evenements',
  employe_terrain: 'planning',
  facturation: 'a_facturer',
  responsable_evenementiel: 'suivi',
}

export function homePath(role: Role, subtype?: FieldSubtype | null): string {
  if (subtype === 'cuisinier') return '/cuisine' // 6.1 : il voit des plats, jamais un événement
  return MODULES.find((m) => m.id === HOME_MODULE[role])!.path
}

// Chemin de la fiche d'un événement selon le rôle : dossier complet (prix) pour les rôles commerciaux, fiche simplifiée pour les autres.
export const eventPath = (role: Role, eventId: string): string => (role === 'admin_ceo' || role === 'commercial' ? `/dossiers/${eventId}` : `/fiche/${eventId}`)

// Changement de rôle en un clic : la page en cours reste-t-elle autorisée pour le nouveau rôle ?
// Les notifications sont ouvertes à tous les rôles ; le reste dépend du module (page de liste ou page de détail).
export function canAccessPath(role: Role, pathname: string, subtype?: FieldSubtype | null): boolean {
  if (pathname === '/notifications') return true
  const under = (base: string) => pathname === base || pathname.startsWith(`${base}/`)
  return MODULES.some((m) => allowed(m, role, subtype) && [m.path, ...(m.subPaths ?? [])].some(under))
}

// Libellé d'un compte dans le sélecteur : « Commercial — Sophie », « Chauffeur — Luc » (le sous-type précise le rôle terrain).
export function accountLabel(role: Role, fieldSubtype: FieldSubtype | null, firstName: string): string {
  return `${fieldSubtype ? FIELD_SUBTYPE_LABELS[fieldSubtype] : ROLE_LABELS[role]} — ${firstName}`
}
