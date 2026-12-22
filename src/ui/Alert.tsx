import type { ReactNode } from 'react'
import { TONES, type Tone } from './tones'

// Message mis en avant dans la page : fond teinté, icône, titre en gras. `role="alert"` seulement pour une erreur qui vient d'arriver.
export function Alert({ tone, title, children, live, className = '' }: { tone: Tone; title?: string; children?: ReactNode; live?: boolean; className?: string }) {
  const { box, line, Icon } = TONES[tone]
  return (
    <div role={live ? 'alert' : 'status'} className={`flex items-start gap-3 rounded-ui border-l-8 px-4 py-3 ${box} ${line} ${className}`}>
      <Icon className="mt-0.5 h-6 w-6 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title.replaceAll(' :', '\u00a0:')}</p>}
        {children}
      </div>
    </div>
  )
}
