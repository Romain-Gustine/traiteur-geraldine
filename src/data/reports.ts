import type { IncidentKind, ReportFields } from '../domain/reports'
import { ApiError, api } from './http'

// US2 et 6.5. Le serveur renvoie seulement ce que le rôle peut lire : tout, les incidents qui le concernent, ou « reçu ».
export type Report = ReportFields & { id: string; eventId: string; status: 'brouillon' | 'envoye'; author: string; updatedAt: string; sentAt: string | null }
export type Incident = { id: string; kind: IncidentKind; text: string; author: string; createdAt: string }
export type Photo = { id: string; mine: boolean }
export type ReportFile = { report: Report | null; incidents: Incident[]; photos: Photo[]; canWrite: boolean; reason: string | null; canAddIncident: boolean; canAddPhoto: boolean }
export type ReportSummary = { eventId: string; reference: string; title: string; eventDate: string; report: Report | null; incidents: Incident[]; photos: Photo[] }

export const getReport = (eventId: string) => api<ReportFile>('GET', `/reports/event/${eventId}`)
export const saveReportDraft = (eventId: string, f: ReportFields) => api<ReportFile>('PUT', `/reports/event/${eventId}`, f)
export const sendReport = (eventId: string) => api<ReportFile>('POST', `/reports/event/${eventId}/send`, {})
export const addIncident = (eventId: string, kind: IncidentKind, text: string) => api<ReportFile>('POST', `/reports/event/${eventId}/incidents`, { kind, text })
export const listReports = () => api<ReportSummary[]>('GET', '/reports')
export const photoUrl = (id: string) => `/api/reports/photos/${id}`
export const removePhoto = (id: string) => api<{ ok: true }>('DELETE', `/reports/photos/${id}`)

// Envoi du fichier tel quel : le serveur contrôle sa taille et son type d'après son contenu.
export async function addPhoto(eventId: string, file: Blob): Promise<ReportFile> {
  const res = await fetch(`/api/reports/event/${eventId}/photos`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': file.type || 'application/octet-stream' }, body: file }).catch(() => null)
  if (!res) throw new ApiError(0, 'La photo n’a pas pu être envoyée. Réessayez.')
  const data = (await res.json().catch(() => ({}))) as ReportFile & { error?: string }
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'La photo n’a pas pu être envoyée.', data)
  return data
}
