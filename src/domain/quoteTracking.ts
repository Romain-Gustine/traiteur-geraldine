// 6.6 : suivi d'un devis envoyé au client : Envoyé, Accepté, Refusé, À relancer (avec une date de relance).
import { addDays } from './dates'
import { formatDayMonth } from './format'

export const QUOTE_STATES = ['a_envoyer', 'envoye', 'a_relancer', 'accepte', 'refuse'] as const
export type QuoteState = (typeof QUOTE_STATES)[number]
export const QUOTE_STATE_LABELS: Record<QuoteState, string> = { a_envoyer: 'À envoyer', envoye: 'Envoyé', a_relancer: 'À relancer', accepte: 'Accepté', refuse: 'Refusé' }

export type StoredState = 'envoye' | 'accepte' | 'refuse'
export type QuoteTracking = { status: StoredState; sentAt: string | null; followUpOn: string | null; reason: string | null } | null

// « À relancer » se calcule : un devis envoyé, sans réponse, dont la date de relance est atteinte.
export function quoteState(t: QuoteTracking, today: string): QuoteState {
  if (!t) return 'a_envoyer'
  if (t.status === 'envoye' && t.followUpOn && t.followUpOn <= today) return 'a_relancer'
  return t.status
}

export function describeTracking(t: QuoteTracking, today: string): string {
  const s = quoteState(t, today)
  if (s === 'a_envoyer') return 'Le devis n’a pas encore été envoyé au client.'
  if (s === 'accepte') return 'Le client a accepté le devis.'
  if (s === 'refuse') return `Le client a refusé le devis.${t?.reason ? ` Motif : ${t.reason}` : ''}`
  return `Envoyé le ${t?.sentAt ? formatDayMonth(t.sentAt) : '—'}. ${s === 'a_relancer' ? 'Relance prévue le' : 'À relancer le'} ${t?.followUpOn ? formatDayMonth(t.followUpOn) : '—'}.`
}

export const defaultFollowUp = (today: string, days: number): string => addDays(today, days)
