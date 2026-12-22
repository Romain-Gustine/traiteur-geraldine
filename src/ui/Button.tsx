import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { buttonClass, type ButtonVariant } from './buttonClass'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; loading?: boolean; icon?: ReactNode }

export function Button({ variant = 'secondary', loading, icon, children, disabled, className = '', ...rest }: Props) {
  return (
    <button type="button" disabled={disabled || loading} className={buttonClass(variant, `disabled:cursor-not-allowed disabled:opacity-55 ${className}`)} {...rest}>
      {loading ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  )
}
