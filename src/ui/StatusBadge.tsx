import { STATUS_LABELS, type EventStatus } from '../domain/statuses'
import { TONES, type Tone } from './tones'

// Couleur + icône de forme différente + libellé : jamais la couleur seule.
export function Badge({ tone, children }: { tone: Tone; children: string }) {
  const { box, Icon } = TONES[tone]
  return (
    <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-left text-sm font-bold leading-snug ${box}`}>
      <Icon className="h-5 w-5 shrink-0" aria-hidden />
      {children}
    </span>
  )
}

const statusTone: Record<EventStatus, Tone> = { demande: 'info', devis: 'warn', commande: 'ok', en_cours: 'ok', cloture: 'info', refuse: 'info' }

export function StatusBadge({ status }: { status: EventStatus }) {
  return <Badge tone={statusTone[status]}>{STATUS_LABELS[status]}</Badge>
}
