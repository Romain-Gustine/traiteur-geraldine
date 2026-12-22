import type { ReactNode } from 'react'

export function EmptyState({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="rounded-card border-2 border-dashed border-line bg-surface px-6 py-8 text-center">
      <h2>{title}</h2>
      {text && <p className="mx-auto mt-2 max-w-md text-mention">{text}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  )
}
