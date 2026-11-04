import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { CheckCircle2, XCircle } from 'lucide-react'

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

  const api: ToastApi = { success: (m) => push(m, 'ok'), error: (m) => push(m, 'danger') }

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div aria-live="polite" className="fixed inset-x-4 bottom-4 z-50 flex flex-col items-center gap-2 md:inset-x-auto md:right-6 md:items-end">
        {items.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`flex w-full max-w-md items-start gap-3 rounded-ui border px-4 py-3 shadow-soft md:w-auto ${
              t.tone === 'ok' ? 'border-ok bg-ok-bg text-ok' : 'border-danger bg-danger-bg text-danger'
            }`}
          >
            {t.tone === 'ok' ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden /> : <XCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />}
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast doit être utilisé dans un ToastProvider')
  return ctx
}
