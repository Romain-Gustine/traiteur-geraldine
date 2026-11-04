import { CheckCircle2, CircleAlert, CircleDot, XCircle } from 'lucide-react'
import { STATUS_LABELS, type EventStatus } from '../domain/statuses'

type Tone = 'ok' | 'warn' | 'danger' | 'info'

const tones: Record<Tone, { cls: string; Icon: typeof CheckCircle2 }> = {
  ok: { cls: 'bg-ok-bg text-ok', Icon: CheckCircle2 },
  warn: { cls: 'bg-warn-bg text-warn', Icon: CircleAlert },
  danger: { cls: 'bg-danger-bg text-danger', Icon: XCircle },
  info: { cls: 'bg-info-bg text-info', Icon: CircleDot },
}

// Couleur + icône + libellé : jamais la couleur seule.
export function Badge({ tone, children }: { tone: Tone; children: string }) {
  const { cls, Icon } = tones[tone]
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium ${cls}`}>
      <Icon className="h-4 w-4" aria-hidden />
      {children}
    </span>
  )
}

const statusTone: Record<EventStatus, Tone> = {
  demande: 'info',
  devis: 'warn',
  commande: 'ok',
  en_cours: 'ok',
  cloture: 'info',
}

export function StatusBadge({ status }: { status: EventStatus }) {
  return <Badge tone={statusTone[status]}>{STATUS_LABELS[status]}</Badge>
}
