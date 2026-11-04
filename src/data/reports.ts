import type { ReportFields } from '../domain/reports'
import { ApiError, api } from './http'

export type Report = ReportFields & { id: string; eventId: string; status: 'brouillon' | 'envoye'; author: string; updatedAt: string; sentAt: string | null }
export type ReportAccess = { report: Report | null; canWrite: boolean; reason: string | null }
export type SentReport = Report & { reference: string; title: string; eventDate: string; hasIncidents: boolean }

// Renvoie null si le rôle n'a aucun accès aux rapports (403) : la section est alors simplement absente.
export async function getReport(eventId: string): Promise<ReportAccess | null> {
  try {
    return await api<ReportAccess>('GET', `/reports/event/${eventId}`)
  } catch (e) {
    if (e instanceof ApiError && (e.status === 403 || e.status === 404)) return null
    throw e
  }
}
export const saveReportDraft = (eventId: string, f: ReportFields) => api<{ report: Report }>('PUT', `/reports/event/${eventId}`, f)
export const sendReport = (eventId: string) => api<{ report: Report }>('POST', `/reports/event/${eventId}/send`, {})
export const listSentReports = () => api<SentReport[]>('GET', '/reports')
