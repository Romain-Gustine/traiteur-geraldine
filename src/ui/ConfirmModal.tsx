import type { ReactNode } from 'react'
import { Button } from './Button'
import { Modal } from './Modal'

type Props = {
  open: boolean
  title: string
  message: ReactNode
  confirmLabel: string // libellé explicite, ex. « Supprimer la ligne »
  cancelLabel?: string
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}

// Confirmation avant toute action irréversible.
export function ConfirmModal({ open, title, message, confirmLabel, cancelLabel = 'Annuler', danger, onConfirm, onCancel }: Props) {
  return (
    <Modal open={open} title={title} onClose={onCancel} closable={false}>
      <div>{message}</div>
      <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button onClick={onCancel}>{cancelLabel}</Button>
        <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>{confirmLabel}</Button>
      </div>
    </Modal>
  )
}
