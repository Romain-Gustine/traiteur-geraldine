import type { Settings } from '../domain/settings'
import { api } from './http'

// 6.4 : réglages du CEO (le serveur refuse tous les autres rôles).
export const getSettings = () => api<Settings>('GET', '/settings')
export const saveSettings = (s: Partial<Settings>) => api<Settings>('PUT', '/settings', s)
