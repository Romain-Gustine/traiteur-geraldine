import type { AssignRole } from '../domain/assignments'
import type { PlanningRange } from '../domain/planning'
import { api } from './http'

type Hours = { start: string; end: string }
export type PlanningItem = {
  eventId: string
  reference: string
  title: string
  status: string
  eventDate: string
  startTime: string | null
  endTime: string | null
  hours: Hours // mes heures, encodées par les RH
  location: string | null
  role: AssignRole | null
  vehicles: { name: string; plate: string }[]
}
export type PlannedShift = Hours & { id: string; day: string; place: string; placeLabel: string }

// 6.6 : chauffeur, livraisons du jour dans l'ordre. Ni couverts, ni détails de l'événement.
export type TourStop = {
  eventId: string; reference: string; title: string; departure: string | null; arrival: string | null; location: string | null; contact: string | null; receiver: string | null
  notes: string | null; departedAt: string | null; warning: string | null; vehicles: { name: string; plate: string }[]; dishes: string[]; material: { label: string; quantity: number; unit: string }[]
}
export const getMyTour = () => api<{ day: string; stops: TourStop[] }>('GET', '/planning/tour')

// US5 : uniquement mes affectations (le serveur filtre sur la personne connectée).
export const getMyPlanning = (range: PlanningRange) => api<{ range: PlanningRange; from: string; to: string; items: PlanningItem[]; shifts: PlannedShift[] }>('GET', `/planning?range=${range}`)
