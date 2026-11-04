// US12-1 : types de prestation.

export const SERVICE_TYPES = [
  'buffet_froid',
  'buffet_chaud',
  'mariage',
  'evenement_entreprise',
  'reception_sur_mesure',
  'livraison',
] as const
export type ServiceType = (typeof SERVICE_TYPES)[number]

export const SERVICE_TYPE_LABELS: Record<ServiceType, string> = {
  buffet_froid: 'Buffet froid',
  buffet_chaud: 'Buffet chaud',
  mariage: 'Mariage',
  evenement_entreprise: 'Événement d’entreprise',
  reception_sur_mesure: 'Réception sur mesure',
  livraison: 'Livraison',
}
