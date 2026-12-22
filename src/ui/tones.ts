import { CheckCircle2, CircleDot, OctagonX, TriangleAlert } from 'lucide-react'

export type Tone = 'ok' | 'warn' | 'danger' | 'info'

// Un statut = une couleur + une icône de FORME différente + un libellé (lisible sans distinguer les couleurs).
export const TONES: Record<Tone, { box: string; line: string; bar: string; text: string; Icon: typeof CheckCircle2 }> = {
  ok: { box: 'bg-ok-bg text-ok-on', line: 'border-l-ok-line', bar: 'before:bg-ok-line', text: 'text-ok', Icon: CheckCircle2 }, // rond coché
  warn: { box: 'bg-warn-bg text-warn-on', line: 'border-l-warn-line', bar: 'before:bg-warn-line', text: 'text-warn', Icon: TriangleAlert }, // triangle
  danger: { box: 'bg-danger-bg text-danger-on', line: 'border-l-danger-line', bar: 'before:bg-danger-line', text: 'text-danger', Icon: OctagonX }, // octogone
  info: { box: 'bg-info-bg text-info-on', line: 'border-l-info-line', bar: 'before:bg-info-line', text: 'text-info', Icon: CircleDot }, // point
}
