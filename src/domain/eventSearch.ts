import { formatDate } from './format'
import type { EventStatus } from './statuses'

// Données minimales nécessaires pour rechercher / trier dans la liste (US12-4).
export type SearchableEvent = {
  reference: string
  status: EventStatus
  eventDate: string | null
  clientName: string // « Prénom Nom société »
}

const normalize = (s: string): string =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

// US12-4 : recherche par nom de client, date d'événement (JJ/MM/AAAA, partielle acceptée) ou référence.
export function matchesSearch(ev: SearchableEvent, query: string): boolean {
  const q = normalize(query)
  if (q === '') return true
  return (
    normalize(ev.clientName).includes(q) ||
    normalize(ev.reference).includes(q) ||
    (ev.eventDate !== null && (formatDate(ev.eventDate).includes(q) || ev.eventDate.includes(q)))
  )
}

// US12-4 : filtre par statut ('tous' = pas de filtre).
export function matchesStatus(ev: SearchableEvent, status: EventStatus | 'tous'): boolean {
  return status === 'tous' || ev.status === status
}

// US12-4 : tri par date d'événement ; les dossiers sans date (brouillons) passent toujours en dernier.
export function sortByDate<T extends { eventDate: string | null }>(events: readonly T[], direction: 'asc' | 'desc'): T[] {
  const sign = direction === 'asc' ? 1 : -1
  return [...events].sort((a, b) => {
    if (a.eventDate === b.eventDate) return 0
    if (a.eventDate === null) return 1
    if (b.eventDate === null) return -1
    return a.eventDate < b.eventDate ? -sign : sign
  })
}

// Listes : ouverture sur le jour J. Aujourd'hui puis l'avenir (du plus proche au plus lointain), les dossiers sans date, enfin le passé récent.
export function sortFromToday<T extends { eventDate: string | null }>(events: readonly T[], today: string): T[] {
  const rank = (d: string | null) => (d === null ? 1 : d >= today ? 0 : 2)
  return [...events].sort((a, b) => {
    const r = rank(a.eventDate) - rank(b.eventDate)
    if (r !== 0 || !a.eventDate || !b.eventDate) return r
    return rank(a.eventDate) === 0 ? a.eventDate.localeCompare(b.eventDate) : b.eventDate.localeCompare(a.eventDate)
  })
}
