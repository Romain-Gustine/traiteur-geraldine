// 6.5 : ce qu'un responsable doit regarder sur un événement, en un coup d'œil. Un événement lointain sans noms affectés n'est pas une alerte.
import { CHECKLIST_LABELS, type Checklist } from './checklists'
import { daysBetween } from './dates'
import { THRESHOLDS } from './indicators'

export type FollowedEvent = {
  eventDate: string
  missing: string // « 1 serveur, 1 chauffeur »
  checklists: readonly Pick<Checklist, 'id' | 'done' | 'total' | 'complete'>[]
  changesPending: number
  departedAt: string | null
  departureNote: string | null
}
export type Issue = { level: 'danger' | 'warn' | 'info'; text: string }

export function issuesOf(e: FollowedEvent, today: string): Issue[] {
  const out: Issue[] = []
  const days = daysBetween(today, e.eventDate)
  if (e.departureNote) out.push({ level: 'danger', text: `Parti avec une ${e.departureNote.charAt(0).toLowerCase()}${e.departureNote.slice(1)}` })
  if (e.missing) out.push({ level: days > THRESHOLDS.orangeFrom ? 'info' : days < THRESHOLDS.orangeTo ? 'danger' : 'warn', text: `Il manque ${e.missing}` })
  if (e.changesPending > 0) out.push({ level: 'warn', text: 'Une modification attend l’accord du CEO' })
  if (days === 0 && !e.departedAt) for (const l of e.checklists) if (!l.complete) out.push({ level: 'warn', text: `Départ, liste ${CHECKLIST_LABELS[l.id].toLowerCase()} : ${l.done} sur ${l.total}` })
  return out
}
