import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { TONES } from './tones'

type ToastItem = { id: number; message: string; tone: 'ok' | 'danger' }
type ToastApi = { success: (message: string) => void; error: (message: string) => void }

const ToastContext = createContext<ToastApi | null>(null)

// Confirmation visible après chaque enregistrement (zone annoncée aux lecteurs d'écran).
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])

  const push = useCallback((message: string, tone: ToastItem['tone']) => {
    const id = Date.now() + Math.random()
    setItems((prev) => [...prev, { id, message, tone }])
    setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), 5000)
  }, [])

  // Objet stable : les écrans le mettent en dépendance de leurs chargements.
  const api = useMemo<ToastApi>(() => ({ success: (m) => push(m, 'ok'), error: (m) => push(m, 'danger') }), [push])

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-4 z-50 print:hidden flex flex-col items-center gap-2 md:inset-x-auto md:right-6 md:items-end">
        {items.map((t) => {
          const { box, line, Icon } = TONES[t.tone]
          return (
            <div key={t.id} role="status" className={`flex w-full max-w-md items-start gap-3 rounded-ui border-l-8 px-4 py-3 font-semibold shadow-lg md:w-auto ${box} ${line}`}>
              <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
              <span>{t.message}</span>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast doit être utilisé dans un ToastProvider')
  return ctx
}
