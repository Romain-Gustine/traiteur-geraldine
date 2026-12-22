import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'

// Détail à la demande : replié par défaut, titre explicite.
export function Disclosure({ summary, children, open, className = '' }: { summary: ReactNode; children: ReactNode; open?: boolean; className?: string }) {
  return (
    <details open={open} className={`group rounded-ui border border-line bg-surface shadow-soft ${className}`}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-ui px-4 py-2 font-semibold hover:bg-accent-soft [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">{summary}</span>
        <ChevronDown className="h-5 w-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="border-t border-line p-4">{children}</div>
    </details>
  )
}
