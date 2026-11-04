import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'

const control =
  'w-full min-h-11 rounded-ui border bg-surface px-3 py-2 text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-accent'

type FieldShellProps = {
  label: string
  hint?: string
  error?: string
  missing?: boolean // champ obligatoire encore manquant (US12-2) : marquage visible, pas bloquant
  required?: boolean
  id: string
  children: ReactNode
}

function FieldShell({ label, hint, error, missing, required, id, children }: FieldShellProps) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
        {required && <span className="text-muted font-normal"> (obligatoire)</span>}
      </label>
      {children}
      {hint && !error && <p className="text-sm text-muted">{hint}</p>}
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      {missing && !error && <p className="text-sm text-warn">À compléter avant de préparer le devis.</p>}
    </div>
  )
}

const border = (error?: string, missing?: boolean) =>
  error ? 'border-danger' : missing ? 'border-warn border-dashed' : 'border-line'

type Shared = Omit<FieldShellProps, 'id' | 'children'>

export function Input({ label, hint, error, missing, required, className = '', ...rest }: Shared & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId()
  return (
    <FieldShell {...{ label, hint, error, missing, required, id }}>
      <input id={id} aria-invalid={!!error} className={`${control} ${border(error, missing)} ${className}`} {...rest} />
    </FieldShell>
  )
}

export function Select({ label, hint, error, missing, required, children, ...rest }: Shared & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId()
  return (
    <FieldShell {...{ label, hint, error, missing, required, id }}>
      <select id={id} aria-invalid={!!error} className={`${control} ${border(error, missing)}`} {...rest}>
        {children}
      </select>
    </FieldShell>
  )
}

export function Textarea({ label, hint, error, missing, required, ...rest }: Shared & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId()
  return (
    <FieldShell {...{ label, hint, error, missing, required, id }}>
      <textarea id={id} rows={4} className={`${control} ${border(error, missing)}`} {...rest} />
    </FieldShell>
  )
}
