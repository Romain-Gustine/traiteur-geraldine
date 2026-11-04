import { api } from './http'

export type AuditEntry = {
  id: number
  table: string
  field: string
  oldValue: string | null
  newValue: string | null
  changedBy: string | null // nom de l'auteur
  changedAt: string
}

// Historique d'un dossier (admin_ceo et commercial uniquement, contrôlé par le serveur).
export const listAuditForEvent = (eventId: string) => api<AuditEntry[]>('GET', `/events/${eventId}/history`)
