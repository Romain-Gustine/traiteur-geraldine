export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost'

const BASE = 'inline-flex items-center justify-center gap-2 rounded-pill border-2 text-center font-semibold leading-tight transition-colors [&>svg]:shrink-0'
const VARIANTS: Record<ButtonVariant, string> = {
  // Un seul bouton principal par écran. 56 px de haut, en pilule.
  primary: 'border-accent bg-accent text-accent-contrast hover:border-accent-hover hover:bg-accent-hover min-h-14 px-6 py-3',
  secondary: 'border-control bg-button text-button-ink hover:bg-accent-soft min-h-12 px-5 py-2',
  danger: 'border-danger bg-danger text-white hover:opacity-90 min-h-12 px-6 py-2',
  ghost: 'border-transparent text-accent-ink underline underline-offset-4 hover:bg-accent-soft min-h-11 px-3 py-2',
}

// Même apparence pour un vrai bouton et pour un lien qui se présente comme un bouton.
export const buttonClass = (variant: ButtonVariant = 'secondary', extra = ''): string => `${BASE} ${VARIANTS[variant]} ${extra}`
