import type { AssignRole, Conflict, CoverageLine } from '../domain/assignments'
import type { ResourceNeeds } from '../domain/feasibility'
import type { ShiftPlace } from '../domain/shifts'
import { ApiError, api } from './http'

export type AssignEventBrief = {
  id: string
  reference: string
  status: string
  title: string
  eventDate: string
  startTime: string | null
  endTime: string | null
  location: string | null
  guestCount: number | null
  coverage: CoverageLine[]
  complete: boolean
}

export type AssignedItem = { id: string; userId: string | null; name: string | null; role: AssignRole | null; fieldSubtype: string | null; vehicleId: string | null; vehicleName: string | null; plate: string | null; forcedReason: string | null; hours: { start: string; end: string } | null }
export type Candidate = { id: string; name: string; role: string; fieldSubtype: string | null; roles: AssignRole[]; alreadyAssigned: boolean; conflicts: Conflict[] }
export type VehicleCandidate = { id: string; name: string; plate: string; kind: string; alreadyAssigned: boolean; conflicts: Conflict[] }
export type AssignDetail = {
  event: AssignEventBrief & { notes: string | null }
  needs: ResourceNeeds
  coverage: CoverageLine[]
  assigned: AssignedItem[]
  candidates: Candidate[]
  vehicles: VehicleCandidate[]
  absences: { userId: string; name: string; type: string; startDate: string; endDate: string }[]
}
export type WeekDay = { date: string; events: (AssignEventBrief & { people: { name: string; role: AssignRole }[]; vehicles: string[] })[] }

export const listAssignable = () => api<AssignEventBrief[]>('GET', '/assignments/events')
export const getAssignDetail = (id: string) => api<AssignDetail>('GET', `/assignments/events/${id}`)
export const getWeekPlanning = (start?: string) => api<{ start: string; days: WeekDay[] }>('GET', `/assignments/week${start ? `?start=${start}` : ''}`)
export const removeAssignment = (id: string) => api<{ ok: true }>('DELETE', `/assignments/${id}`)

// Affecte ; en cas de conflit le serveur répond 409 avec la liste, relayée ici sous forme de `conflicts`.
export async function assign(eventId: string, body: { userId?: string; vehicleId?: string; roleOnEvent?: AssignRole; forceReason?: string }): Promise<{ ok: true } | { ok: false; conflicts: Conflict[]; message: string }> {
  try {
    await api<{ id: string }>('POST', `/assignments/events/${eventId}`, body)
    return { ok: true }
  } catch (e) {
    const b = e instanceof ApiError ? (e.body as { conflicts?: Conflict[] } | null) : null
    if (e instanceof ApiError && b?.conflicts) return { ok: false, conflicts: b.conflicts, message: e.message }
    throw e
  }
}

// 6.2 : une journée de l'équipe : qui fait quoi, et à quelles heures.
export type DayWork = { assignmentId: string; eventId: string; title: string; location: string | null; role: AssignRole; encoded: boolean; closed: boolean; start: string; end: string }
export type DayPerson = { id: string; name: string; role: string; fieldSubtype: string | null; canLead: boolean; absent: boolean; available: boolean; events: DayWork[]; shift: { id: string; start: string; end: string; place: ShiftPlace } | null }
export const getTeamDay = (day: string) => api<{ day: string; today: string; people: DayPerson[] }>('GET', `/assignments/day?day=${day}`)
export const saveHours = (assignmentId: string, start: string, end: string) => api<{ ok: true }>('PUT', `/assignments/hours/${assignmentId}`, { start, end })
export const saveShift = (body: { userId: string; day: string; start: string; end: string; place: ShiftPlace }) => api<{ ok: true }>('POST', '/assignments/shifts', body)
export const removeShift = (id: string) => api<{ ok: true }>('DELETE', `/assignments/shifts/${id}`)
