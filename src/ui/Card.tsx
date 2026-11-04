import type { HTMLAttributes, ReactNode } from 'react'

type Props = HTMLAttributes<HTMLDivElement> & { title?: string; actions?: ReactNode }

// Surface blanche, bordure fine, ombre très légère, filet doré discret sous le titre.
export function Card({ title, actions, children, className = '', ...rest }: Props) {
  return (
    <section className={`rounded-ui border border-line bg-surface p-5 shadow-soft md:p-6 ${className}`} {...rest}>
      {(title || actions) && (
        <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {title && (
            <h2 className="text-2xl">
              {title}
              <span className="mt-1 block h-px w-10 bg-gold" aria-hidden />
            </h2>
          )}
          {actions}
        </header>
      )}
      {children}
    </section>
  )
}
