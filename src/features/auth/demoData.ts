// Comptes de démonstration : données exclusivement fictives.
// Partagé entre le script de seed (Node) et le bloc « Comptes de démonstration » et le menu « Changer de rôle ».

import type { FieldSubtype, Role } from '../../domain/roles.ts'

export type DemoAccount = {
  email: string
  firstName: string
  lastName: string
  role: Role
  fieldSubtype?: FieldSubtype
}

export const DEMO_PASSWORD = 'Demo-2026!'

export const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  { email: 'admin@demo.example.com', firstName: 'Marc', lastName: 'Lambert', role: 'admin_ceo' },
  { email: 'commercial@demo.example.com', firstName: 'Sophie', lastName: 'Renard', role: 'commercial' },
  { email: 'evenementiel@demo.example.com', firstName: 'Karim', lastName: 'Lefort', role: 'responsable_evenementiel' },
  { email: 'rh@demo.example.com', firstName: 'Julien', lastName: 'Moreau', role: 'rh_logistique' },
  { email: 'cuisine@demo.example.com', firstName: 'Nadia', lastName: 'Benali', role: 'responsable_cuisine' },
  { email: 'maitrehotel@demo.example.com', firstName: 'Thomas', lastName: 'Peeters', role: 'maitre_hotel' },
  { email: 'chauffeur@demo.example.com', firstName: 'Luc', lastName: 'Janssens', role: 'employe_terrain', fieldSubtype: 'chauffeur' },
  { email: 'cuisinier@demo.example.com', firstName: 'Inès', lastName: 'Dubois', role: 'employe_terrain', fieldSubtype: 'cuisinier' },
  { email: 'serveur@demo.example.com', firstName: 'Hugo', lastName: 'Claes', role: 'employe_terrain', fieldSubtype: 'serveur' },
  { email: 'flexi@demo.example.com', firstName: 'Léa', lastName: 'Vermeulen', role: 'employe_terrain', fieldSubtype: 'flexi_job' },
  { email: 'facturation@demo.example.com', firstName: 'Anne', lastName: 'Maes', role: 'facturation' },
]
