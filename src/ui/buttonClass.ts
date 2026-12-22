export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost'

const BASE = 'inline-flex items-center justify-center gap-2 rounded-ui border-2 text-center font-semibold leading-tight transition-colors'
const VARIANTS: Record<ButtonVariant, string> = {
  // Un seul bouton principal par écran. 56 px sur mobile, 48 px sur ordinateur.
  primary: 'border-accent bg-accent text-accent-contrast hover:border-accent-hover hover:bg-accent-hover min-h-14 md:min-h-12 px-6 py-2',
  secondary: 'border-control bg-surface text-ink hover:bg-accent-soft min-h-12 md:min-h-11 px-5 py-2',
  danger: 'border-danger bg-danger text-white hover:opacity-90 min-h-12 md:min-h-11 px-5 py-2',
  ghost: 'border-transparent text-accent-ink underline underline-offset-4 hover:bg-accent-soft min-h-11 px-3 py-2',
}

// Même apparence pour un vrai bouton et pour un lien qui se présente comme un bouton.
export const buttonClass = (variant: ButtonVariant = 'secondary', extra = ''): string => `${BASE} ${VARIANTS[variant]} ${extra}`
