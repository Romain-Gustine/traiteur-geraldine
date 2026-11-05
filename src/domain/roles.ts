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
}

export const FIELD_SUBTYPE_LABELS: Record<FieldSubtype, string> = {
  chauffeur: 'Chauffeur',
  cuisinier: 'Cuisinier',
  serveur: 'Serveur',
  flexi_job: 'Flexi-job',
}

export type ModuleId =
  | 'dossiers'
  | 'catalogue'
  | 'styleguide'
  | 'tableau_de_bord'
  | 'affectations'
  | 'planning_semaine'
  | 'planning'
  | 'mes_evenements'
  | 'fiche_evenement'
  | 'modifications'
  | 'a_facturer'
  | 'mes_absences'
  | 'absences_rh'
  | 'rapports'
  | 'achats'

export type AppModule = {
  id: ModuleId
  label: string
  path: string
  roles: readonly Role[]
  available: boolean // false = pas encore construit : absent de la navigation
  nav?: boolean // false = accessible par lien seulement (ex. la fiche d'un événement)
  subPaths?: readonly string[] // autres préfixes d'URL qui dépendent du même module (ex. /factures/:id pour « À facturer »)
}

const INTERNAL: readonly Role[] = ROLES
const TERRAIN: readonly Role[] = ['employe_terrain', 'maitre_hotel']

export const MODULES: readonly AppModule[] = [
  { id: 'tableau_de_bord', label: 'Tableau de bord', path: '/tableau-de-bord', roles: ['admin_ceo'], available: true }, // US10
  { id: 'dossiers', label: 'Dossiers', path: '/dossiers', roles: ['admin_ceo', 'commercial'], available: true }, // US12
  { id: 'modifications', label: 'Demandes de modification', path: '/modifications', roles: ['admin_ceo'], available: true }, // US6
  { id: 'affectations', label: 'Affectations', path: '/affectations', roles: ['admin_ceo', 'rh_logistique'], available: true }, // US7
  { id: 'planning_semaine', label: 'Planning de la semaine', path: '/planning-semaine', roles: ['admin_ceo', 'rh_logistique'], available: true }, // US7
  { id: 'absences_rh', label: 'Absences à valider', path: '/absences', roles: ['admin_ceo', 'rh_logistique'], available: true }, // US3
  { id: 'planning', label: 'Mon planning', path: '/planning', roles: ['employe_terrain'], available: true }, // US5
  { id: 'mes_evenements', label: 'Mes événements', path: '/mes-evenements', roles: ['maitre_hotel'], available: true }, // US1, US5
  { id: 'achats', label: 'Production et achats', path: '/achats', roles: ['admin_ceo', 'responsable_cuisine'], available: true }, // US9
  { id: 'catalogue', label: 'Catalogue et prix', path: '/catalogue', roles: ['admin_ceo', 'responsable_cuisine'], available: true }, // US4B
  { id: 'a_facturer', label: 'À facturer', path: '/a-facturer', roles: ['admin_ceo', 'facturation'], available: true, subPaths: ['/factures'] }, // US8
  { id: 'rapports', label: 'Rapports d’événements', path: '/rapports', roles: ['admin_ceo', 'commercial', 'rh_logistique', 'facturation'], available: true }, // US2
  { id: 'mes_absences', label: 'Mes absences', path: '/mes-absences', roles: INTERNAL, available: true }, // US3
  { id: 'fiche_evenement', label: 'Fiche événement', path: '/fiche', roles: INTERNAL, available: true, nav: false }, // US1
  { id: 'styleguide', label: 'Guide de style', path: '/styleguide', roles: ['admin_ceo'], available: true },
]

// Modules à afficher dans la navigation : ceux qui existent et sont autorisés pour le rôle.
export function modulesForRole(role: Role): AppModule[] {
  return MODULES.filter((m) => m.roles.includes(role) && m.available && m.nav !== false)
}

export function canAccessModule(role: Role, id: ModuleId): boolean {
  return MODULES.some((m) => m.id === id && m.available && m.roles.includes(role))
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
}

export function homePath(role: Role): string {
  const preferred = MODULES.find((m) => m.id === HOME_MODULE[role] && m.available)
  return preferred?.path ?? modulesForRole(role)[0]?.path ?? '/notifications'
}

// Chemin de la fiche d'un événement selon le rôle : dossier complet (prix) pour les rôles commerciaux, fiche simplifiée pour les autres.
export const eventPath = (role: Role, eventId: string): string => (role === 'admin_ceo' || role === 'commercial' ? `/dossiers/${eventId}` : `/fiche/${eventId}`)
export const TERRAIN_ROLES = TERRAIN

// Changement de rôle en un clic : la page en cours reste-t-elle autorisée pour le nouveau rôle ?
// Les notifications sont ouvertes à tous les rôles ; le reste dépend du module (page de liste ou page de détail).
export function canAccessPath(role: Role, pathname: string): boolean {
  if (pathname === '/notifications') return true
  const under = (base: string) => pathname === base || pathname.startsWith(`${base}/`)
  return MODULES.some((m) => m.available && m.roles.includes(role) && [m.path, ...(m.subPaths ?? [])].some(under))
}

// Libellé d'un compte dans le sélecteur : « Commercial — Sophie », « Chauffeur — Luc » (le sous-type précise le rôle terrain).
export function accountLabel(role: Role, fieldSubtype: FieldSubtype | null, firstName: string): string {
  return `${fieldSubtype ? FIELD_SUBTYPE_LABELS[fieldSubtype] : ROLE_LABELS[role]} — ${firstName}`
}
