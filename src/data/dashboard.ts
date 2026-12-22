import type { Indicator } from '../domain/indicators'
import type { EventStatus } from '../domain/statuses'
import { api } from './http'
import type { RevenueDay } from './revenue'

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
  preparing: boolean // contrôles du départ encore à terminer (veille et jour J)
  departureNote: string | null // parti avec une liste incomplète
  missing: string // « 1 serveur, 1 chauffeur »
  shortages: string[] // « Chaises : 100 en stock, 120 requis »
}

export type Dashboard = {
  weekStart: string
  weekEnd: string
  previousWeek: string
  nextWeek: string
  revenue: { days: RevenueDay[]; total: number; today: number } // 6.4 : les chiffres d'abord
  kitchen: string[] // 6.1 : jours où la cuisine manque de cuisiniers
  kpis: { events: number; guests: number; staffedPct: number | null; quotesPending: number; overridesPending: number; changesPending: number; toInvoice: number; followUps: number }
  today: string
  urgent: DashboardEvent[] // rouge et orange, d'aujourd'hui à J+7
  days: { date: string; events: DashboardEvent[] }[]
}

// US10 : tableau de bord de la semaine (admin_ceo). `week` = un jour quelconque de la semaine voulue.
export const getDashboard = (week?: string) => api<Dashboard>('GET', `/dashboard${week ? `?week=${week}` : ''}`)
