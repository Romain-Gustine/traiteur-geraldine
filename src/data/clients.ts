import type { ClientSource, SourceStat } from '../domain/clientSources'
import { api } from './http'

export type Client = {
  id: string
  lastName: string
  firstName: string
  company: string | null
  phone: string | null
  email: string | null
  source: ClientSource | null // 6.7 : comment le client nous a connus
}

export type ClientInput = Omit<Client, 'id'>

// US12-1 : retrouver un client existant (nom, prénom, société ou e-mail) pour le réutiliser.
export const searchClients = (query: string) => api<Client[]>('GET', `/clients?q=${encodeURIComponent(query.trim())}`)

export const getClient = (id: string) => api<Client>('GET', `/clients/${id}`)

export const createClientRecord = (input: ClientInput) => api<Client>('POST', '/clients', input)

export const updateClientRecord = (id: string, input: ClientInput) => api<{ ok: true }>('PUT', `/clients/${id}`, input).then(() => undefined)

export const listClientSources = () => api<SourceStat[]>('GET', '/clients/sources')
