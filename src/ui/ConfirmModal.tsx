import { useEffect, useRef } from 'react'
import { Button } from './Button'

type Props = {
  open: boolean
  title: string
  message: string
  confirmLabel: string // libellé explicite, ex. « Supprimer la ligne »
  cancelLabel?: string
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}

// Confirmation avant toute action irréversible. Utilise <dialog> : focus piégé et Échap gérés par le navigateur.
export function ConfirmModal({ open, title, message, confirmLabel, cancelLabel = 'Annuler', danger, onConfirm, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        onCancel()
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-ui border border-line bg-surface p-6 text-ink shadow-soft backdrop:bg-black/40"
    >
      <h2 className="text-2xl">{title}</h2>
      <p className="mt-3">{message}</p>
      <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button onClick={onCancel}>{cancelLabel}</Button>
        <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  )
}
