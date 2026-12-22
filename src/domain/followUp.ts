// 6.3 : ce qu'un responsable doit regarder sur un événement. Un événement lointain sans noms affectés n'est PAS une alerte (6.5).
import { CHECKLIST_LABELS, type ChecklistId } from './checklists'
import { daysBetween } from './dates'
import { THRESHOLDS } from './indicators'
import { PROPOSAL_DOMAINS, PROPOSAL_LABELS, type ProposalDomain, type ProposalStatus } from './proposals'

export type Issue = { level: 'danger' | 'warn' | 'info'; text: string }
export type Followed = {
  eventDate: string
  staffed: boolean
  proposals: Record<ProposalDomain, ProposalStatus>
  checklists: readonly { id: ChecklistId; done: number; total: number; complete: boolean }[]
  changesPending: number
  unreadNotes: number
}

export function issuesOf(e: Followed, today: string): Issue[] {
  const days = daysBetween(today, e.eventDate)
  const out: Issue[] = []
  if (!e.staffed && days <= THRESHOLDS.orangeFrom) out.push({ level: days < THRESHOLDS.orangeTo ? 'danger' : 'warn', text: 'Équipe ou véhicules incomplets' })
  for (const d of PROPOSAL_DOMAINS) {
    if (e.proposals[d] === 'a_revalider') out.push({ level: 'warn', text: `${PROPOSAL_LABELS[d]} : à revalider après une modification` })
  }
  if (e.changesPending > 0) out.push({ level: 'warn', text: e.changesPending > 1 ? `${e.changesPending} modifications attendent un accord` : 'Une modification attend un accord' })
  if (e.unreadNotes > 0) out.push({ level: 'warn', text: e.unreadNotes > 1 ? `${e.unreadNotes} notes pas encore lues` : 'Une note pas encore lue' })
  if (days === 0) for (const l of e.checklists) if (!l.complete) out.push({ level: 'warn', text: `${CHECKLIST_LABELS[l.id]} : ${l.done} sur ${l.total}` })
  const waiting = PROPOSAL_DOMAINS.filter((d) => e.proposals[d] === 'a_valider')
  if (waiting.length > 0) out.push({ level: 'info', text: `Proposition à valider : ${waiting.map((d) => PROPOSAL_LABELS[d].toLowerCase()).join(', ')}` })
  return out
}
