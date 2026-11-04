import { api } from './http'

export type AppNotification = { id: string; eventId: string | null; kind: string; title: string; lines: string[]; createdAt: string; read: boolean }

export const listNotifications = () => api<{ unread: number; items: AppNotification[] }>('GET', '/notifications')
export const markRead = (id: string) => api<{ ok: true }>('POST', `/notifications/${id}/read`, {})
export const markAllRead = () => api<{ ok: true }>('POST', '/notifications/read-all', {})
