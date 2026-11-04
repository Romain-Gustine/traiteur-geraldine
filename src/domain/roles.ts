// Rôles et accès aux modules. Les règles de sécurité réelles sont dans la base (RLS) ;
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
  | 'faisabilite'
  | 'planning'
  | 'affectations'
  | 'fiche_evenement'
  | 'tableau_de_bord'
  | 'facturation'

export type AppModule = {
  id: ModuleId
  label: string
  path: string
  roles: readonly Role[]
  available: boolean // false = « Bientôt disponible »
}

// Phase 1 : seuls « dossiers » (US12) et « styleguide » sont réels.
export const MODULES: readonly AppModule[] = [
  { id: 'dossiers', label: 'Dossiers', path: '/dossiers', roles: ['admin_ceo', 'commercial'], available: true },
  { id: 'catalogue', label: 'Catalogue et prix', path: '/catalogue', roles: ['admin_ceo', 'responsable_cuisine'], available: true }, // US4B-1
  { id: 'styleguide', label: 'Guide de style', path: '/styleguide', roles: ['admin_ceo'], available: true },
  { id: 'tableau_de_bord', label: 'Tableau de bord de la semaine', path: '#', roles: ['admin_ceo'], available: false },
  { id: 'affectations', label: 'Affectations du personnel', path: '#', roles: ['admin_ceo'], available: false },
  { id: 'planning', label: 'Planning du jour', path: '#', roles: ['admin_ceo'], available: false },
  { id: 'fiche_evenement', label: 'Fiche événement', path: '#', roles: ['admin_ceo'], available: false },
  { id: 'facturation', label: 'Facturation', path: '#', roles: ['admin_ceo'], available: false },
]

// Modules à afficher dans la navigation : les réels autorisés, plus les « bientôt » pour l'admin uniquement.
export function modulesForRole(role: Role): AppModule[] {
  return MODULES.filter((m) => m.roles.includes(role))
}

export function canAccessModule(role: Role, id: ModuleId): boolean {
  return MODULES.some((m) => m.id === id && m.available && m.roles.includes(role))
}

// Page d'accueil de chaque rôle (identique pour l'instant : l'écran adapte ses raccourcis au rôle).
export function homePath(_role: Role): string {
  return '/accueil'
}
