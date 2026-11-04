import { api } from './http'

export type ToInvoiceItem = { eventId: string; reference: string; title: string; customer: string; eventDate: string; guestCount: number | null; closedAt: string; totalIncl: number; reportSent: boolean }
export type IssuedInvoice = { id: string; eventId: string; number: string; reference: string; customer: string; issuedOn: string; totalIncl: number; exported: boolean }
export type VatRate = { category: string; rate: number }

export type InvoiceReport = { id: string; course: string | null; incidents: string | null; clientRemarks: string | null; gaps: string | null; sentAt: string | null; author: string }

export type InvoiceView = {
  issued: boolean
  number: string | null
  issuedOn: string | null
  event: { id: string; reference: string; title: string; eventDate: string; location: string | null; guestCount: number | null }
  customer: { name: string; company: string | null; email: string | null; phone: string | null } | null
  lines: { label: string; category: string; quantity: number; unitPrice: number; vatRate: number; total: number }[]
  vat: { rate: number; base: number; vat: number }[]
  totalExcl: number
  totalVat: number
  totalIncl: number
  report: InvoiceReport | null // US2 : rapport d'événement envoyé, consultable avant l'émission
}

// US8 : routes réservées à facturation et admin_ceo (contrôlé par le serveur).
export const listToInvoice = () => api<ToInvoiceItem[]>('GET', '/invoices/to-invoice')
export const listIssued = () => api<IssuedInvoice[]>('GET', '/invoices/issued')
export const getInvoice = (eventId: string) => api<InvoiceView>('GET', `/invoices/event/${eventId}`)
export const issueInvoice = (eventId: string) => api<{ id: string; number: string; issuedOn: string }>('POST', `/invoices/event/${eventId}/issue`, {})
export const listVat = () => api<VatRate[]>('GET', '/invoices/vat')
export const saveVat = (category: string, rate: number) => api<VatRate>('PUT', `/invoices/vat/${encodeURIComponent(category)}`, { rate })

// Les exports CSV sont de simples liens de téléchargement (le cookie de session part avec la requête).
export const exportAllUrl = '/api/invoices/export.csv'
export const exportOneUrl = (id: string) => `/api/invoices/${id}/csv`
