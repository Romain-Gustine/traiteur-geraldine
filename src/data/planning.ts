import type { CheckItem } from '../domain/checklists'
import type { AssignRole } from '../domain/assignments'
import type { PlanningRange } from '../domain/planning'
import { api } from './http'

export type PlanningItem = {
  eventId: string
  reference: string
  title: string
  status: string
  eventDate: string
  startTime: string | null
  endTime: string | null
  location: string | null
  role: AssignRole | null
  vehicles: { name: string; plate: string }[]
}

// Chauffeur : livraisons du jour dans l'ordre horaire, avec le matériel à charger.
export type TourStop = { eventId: string; reference: string; title: string; startTime: string | null; location: string | null; contact: string | null; notes: string | null; vehicles: { name: string; plate: string }[]; items: CheckItem[]; canCheck: boolean; changes: string[]; changeIds: string[] }
export const getMyTour = () => api<{ day: string; stops: TourStop[] }>('GET', '/planning/tour')

// US5 : uniquement mes affectations (le serveur filtre sur la personne connectée).
export const getMyPlanning = (range: PlanningRange) => api<{ range: PlanningRange; from: string; to: string; items: PlanningItem[] }>('GET', `/planning?range=${range}`)
