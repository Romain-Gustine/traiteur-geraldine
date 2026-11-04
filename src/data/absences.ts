import type { AbsenceStatus, AbsenceType } from '../domain/absences'
import { api } from './http'

export type Absence = {
  id: string
  userId: string
  name: string
  fieldSubtype: string | null
  role: string
  startDate: string
  endDate: string
  type: AbsenceType
  status: AbsenceStatus
  comment: string | null
  onBehalf: boolean // encodée par les RH pour le compte de l'employé
  createdAt: string
  decidedAt: string | null
  decisionReason: string | null
}

export type AbsenceInputBody = { startDate: string; endDate: string; type: AbsenceType; comment?: string; userId?: string }

export const listMyAbsences = () => api<Absence[]>('GET', '/absences/mine')
export const createAbsence = (body: AbsenceInputBody) => api<Absence>('POST', '/absences', body)
export const cancelAbsence = (id: string) => api<{ ok: true }>('POST', `/absences/${id}/cancel`, {})

// Vue RH (rh_logistique et admin_ceo, contrôlé par le serveur).
export const listAbsencesForHr = (all = false) => api<Absence[]>('GET', `/absences${all ? '?status=toutes' : ''}`)
export const listEmployees = () => api<{ id: string; name: string; role: string; fieldSubtype: string | null }[]>('GET', '/absences/employees')
export const validateAbsence = (id: string) => api<{ ok: true; warnings: string[] }>('POST', `/absences/${id}/validate`, {})
export const refuseAbsence = (id: string, reason: string) => api<{ ok: true; warnings: string[] }>('POST', `/absences/${id}/refuse`, { reason })
