import type { Indicator } from '../domain/indicators'
import type { EventStatus } from '../domain/statuses'
import { api } from './http'

export type DashboardEvent = {
  id: string
  reference: string
  status: EventStatus
  title: string
  eventDate: string
  startTime: string | null
  endTime: string | null
  location: string | null
  client: string | null
  guestCount: number | null
  indicators: { personnel: Indicator; vehicules: Indicator; stock: Indicator }
  staffed: boolean
}

export type Dashboard = {
  weekStart: string
  weekEnd: string
  previousWeek: string
  nextWeek: string
  kpis: { events: number; guests: number; staffedPct: number | null; quotesPending: number; overridesPending: number; changesPending: number; toInvoice: number }
  days: { date: string; events: DashboardEvent[] }[]
}

// US10 : tableau de bord de la semaine (admin_ceo). `week` = un jour quelconque de la semaine voulue.
export const getDashboard = (week?: string) => api<Dashboard>('GET', `/dashboard${week ? `?week=${week}` : ''}`)
