import { SERVICE_TYPE_LABELS, type ServiceType } from './serviceTypes'

// Nom court d'un événement, affiché sur les plannings et les fiches : « Mariage · Fontaine ».
export function eventTitle(serviceType: string | null, client: { company: string | null; lastName: string } | null): string {
  const type = serviceType ? SERVICE_TYPE_LABELS[serviceType as ServiceType] ?? 'Événement' : 'Événement'
  const who = client ? client.company ?? client.lastName : null
  return who ? `${type} · ${who}` : type
}

// Lien d'itinéraire (ouvre l'application de cartes du téléphone).
export const routeUrl = (address: string): string => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`
