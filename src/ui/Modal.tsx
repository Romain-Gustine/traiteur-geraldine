import { useEffect, useId, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

// Fenêtre modale. <dialog> : focus piégé et touche Échap gérés par le navigateur.
export function Modal({ open, title, onClose, children, wide, closable = true }: { open: boolean; title: string; onClose: () => void; children: ReactNode; wide?: boolean; closable?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      className={`m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto rounded-ui border-2 border-control bg-surface p-5 text-ink shadow-soft md:p-6 ${wide ? 'max-w-2xl' : 'max-w-lg'}`}
    >
      <div className="flex items-start justify-between gap-3">
        <h2 id={id} className="text-2xl">{title}</h2>
        {closable && (
          <button type="button" onClick={onClose} aria-label="Fermer la fenêtre" className="-mr-2 -mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-ui hover:bg-accent-soft">
            <X className="h-6 w-6" aria-hidden />
          </button>
        )}
      </div>
      <div className="mt-4">{open && children}</div>
    </dialog>
  )
}
