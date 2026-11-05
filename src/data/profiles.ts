import type { FieldSubtype, Role } from '../domain/roles'
import { ApiError, api } from './http'

export type Profile = {
  id: string
  firstName: string
  lastName: string
  role: Role
  fieldSubtype: FieldSubtype | null
}

// Profil de la session en cours, ou null si personne n'est connecté.
export async function fetchCurrentProfile(): Promise<Profile | null> {
  try {
    return await api<Profile>('GET', '/auth/me')
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return null
    throw e
  }
}

export const login = (email: string, password: string) => api<Profile>('POST', '/auth/login', { email, password })

export const logout = () => api<{ ok: true }>('POST', '/auth/logout')

// Changement de rôle en un clic : le serveur ouvre une vraie session du compte choisi (nouveau cookie).
export type SwitchAccount = { id: string; firstName: string; role: Role; fieldSubtype: FieldSubtype | null }
export const listSwitchAccounts = () => api<SwitchAccount[]>('GET', '/session/accounts')
export const switchSession = (userId: string) => api<Profile>('POST', '/session/switch', { userId })
