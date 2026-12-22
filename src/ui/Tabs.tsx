import { useEffect, useRef, type KeyboardEvent } from 'react'
import type { Tone } from './tones'
import { TONES } from './tones'

export type Tab<T extends string> = { id: T; label: string; count?: number; tone?: Tone }

// Onglets toujours visibles. L'onglet actif est plein ; sur téléphone, la rangée défile horizontalement dans son cadre.
export function Tabs<T extends string>({ tabs, value, onChange, label, className = '' }: { tabs: readonly Tab<T>[]; value: T; onChange: (id: T) => void; label: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  // Rangée plus large que l'écran : l'onglet actif est toujours amené dans le cadre (sans faire défiler la page).
  useEffect(() => {
    const b = box.current
    const on = b?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (b && on) b.scrollLeft = on.offsetLeft - b.offsetLeft - (b.clientWidth - on.offsetWidth) / 2
  }, [value])
  const onKey = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    const next = tabs[(tabs.findIndex((t) => t.id === value) + step + tabs.length) % tabs.length]
    onChange(next.id)
    box.current?.querySelector<HTMLButtonElement>(`[data-tab="${next.id}"]`)?.focus()
  }
  return (
    <div ref={box} role="tablist" aria-label={label} onKeyDown={onKey} className={`flex gap-1 overflow-x-auto rounded-ui border border-line bg-tint p-1 print:hidden ${className}`}>
      {tabs.map((t) => {
        const on = t.id === value
        const Icon = t.tone ? TONES[t.tone].Icon : null
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            data-tab={t.id}
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(t.id)}
            className={`inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-[6px] px-4 font-semibold md:min-h-11 md:px-3.5 ${on ? 'bg-accent text-accent-contrast' : 'text-ink hover:bg-surface'}`}
          >
            {Icon && <Icon className="h-5 w-5" aria-hidden />}
            {t.label}
            {t.count !== undefined && ` (${t.count})`}
          </button>
        )
      })}
    </div>
  )
}
