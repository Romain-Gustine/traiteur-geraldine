import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Loader2 } from 'lucide-react'

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  loading?: boolean
  icon?: ReactNode
}

const styles: Record<Variant, string> = {
  // Un seul bouton principal par écran. 56 px sur mobile, 44 px sur desktop.
  primary: 'bg-accent text-accent-contrast hover:bg-accent-hover min-h-14 md:min-h-11 px-6',
  secondary: 'bg-surface text-ink border border-line hover:bg-accent-soft min-h-11 px-5',
  danger: 'bg-danger text-white hover:opacity-90 min-h-11 px-5',
  ghost: 'text-ink hover:bg-accent-soft min-h-11 px-4',
}

export function Button({ variant = 'secondary', loading, icon, children, disabled, className = '', ...rest }: Props) {
  return (
    <button
      type="button"
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-ui font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${styles[variant]} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  )
}
