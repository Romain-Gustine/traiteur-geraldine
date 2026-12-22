import type { HTMLAttributes, ReactNode } from 'react'
import { TONES, type Tone } from './tones'

type Props = HTMLAttributes<HTMLDivElement> & { title?: string; actions?: ReactNode; tone?: Tone }

// Surface blanche à contour visible. `tone` : liseré de couleur à gauche, pour les cartes à problème.
export function Card({ title, actions, tone, children, className = '', ...rest }: Props) {
  return (
    <section className={`rounded-ui border border-line bg-surface p-4 shadow-soft md:p-5 ${tone ? `border-l-8 ${TONES[tone].line}` : ''} ${className}`} {...rest}>
      {(title || actions) && (
        <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {title && <h2>{title}</h2>}
          {actions}
        </header>
      )}
      {children}
    </section>
  )
}
