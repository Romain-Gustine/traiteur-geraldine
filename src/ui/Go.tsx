import type { ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'

// Pastille brune à flèche blanche : réservée à la NAVIGATION (« Voir le dossier »), sur fond clair.
export const GoChip = ({ className = '' }: { className?: string }) => (
  <span aria-hidden className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-accent-contrast print:hidden ${className}`}><ArrowRight className="h-5 w-5" /></span>
)

export const GoLink = ({ to, children, className = '', onClick }: { to: string; children: ReactNode; className?: string; onClick?: () => void }) => (
  <Link to={to} onClick={onClick} className={`inline-flex min-h-12 items-center gap-3 rounded-pill pr-2 font-semibold text-accent-ink hover:underline print:hidden ${className}`}>{children} <GoChip /></Link>
)
