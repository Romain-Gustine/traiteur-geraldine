import type { AssignRole } from '../domain/assignments'
import type { EventStatus } from '../domain/statuses'
import { api } from './http'

// US1 : fiche simplifiée. Ce type ne contient AUCUN champ financier (le serveur n'en envoie jamais).
export type Sheet = {
  id: string
  reference: string
  status: EventStatus
  title: string
  serviceType: string | null
  eventDate: string
  startTime: string | null
  endTime: string | null
  location: string | null
  guestCount: number | null
  notes: string | null
  onsiteContact: string | null
  menu: { label: string; quantity: number; unit: string }[]
  staff: { name: string; role: AssignRole }[]
  vehicles: { name: string; plate: string }[]
  departure: { time: string | null; departedAt: string | null; note: string | null } // 6.8
  actions: { canStart: boolean; canClose: boolean; assignedMaitreHotel: boolean }
}

export const getSheet = (id: string) => api<Sheet>('GET', `/sheets/${id}`)
export const startEvent = (id: string) => api<{ ok: true }>('POST', `/sheets/${id}/start`, {})
export const closeEvent = (id: string) => api<{ ok: true }>('POST', `/sheets/${id}/close`, {})
