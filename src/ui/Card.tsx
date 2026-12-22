import type { HTMLAttributes, ReactNode } from 'react'
import { TONES, type Tone } from './tones'

type Props = HTMLAttributes<HTMLDivElement> & { title?: string; actions?: ReactNode; tone?: Tone }

// Surface blanche à contour visible. `tone` : liseré de couleur à gauche, pour les cartes à problème.
export function Card({ title, actions, tone, children, className = '', ...rest }: Props) {
  return (
    <section className={`rounded-card border border-line bg-surface p-5 shadow-card md:p-6 ${tone ? `relative overflow-hidden pl-7 before:absolute before:inset-y-0 before:left-0 before:w-2.5 before:content-[''] md:pl-8 ${TONES[tone].bar}` : ''} ${className}`} {...rest}>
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
