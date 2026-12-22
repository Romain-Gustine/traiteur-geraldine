import { useState } from 'react'
import { createAbsence } from '../../data/absences'
import { ApiError } from '../../data/http'
import { ABSENCE_TYPE_LABELS, allowedTypes, checkAbsenceInput, type AbsenceType } from '../../domain/absences'
import { Alert, Button, Input, Select, Textarea, useToast } from '../../ui'

// US3 : formulaire de demande (début, fin, type, commentaire facultatif). Réutilisé par l'employé (pour lui)
// et par les RH (pour le compte d'un employé : `userId`).
export function AbsenceForm({ isFlexiJob, userId, onCreated, submitLabel }: { isFlexiJob: boolean; userId?: string; onCreated: () => void; submitLabel: string }) {
  const toast = useToast()
  const types = allowedTypes(isFlexiJob)
  const [startDate, setStart] = useState('')
  const [endDate, setEnd] = useState('')
  const [type, setType] = useState<AbsenceType>(types[0])
  const [comment, setComment] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    const check = checkAbsenceInput({ startDate, endDate, type, comment }, isFlexiJob)
    if (!check.ok) return setError(check.reason)
    setError(null)
    setBusy(true)
    try {
      await createAbsence({ startDate, endDate, type, comment: comment.trim() || undefined, userId })
      toast.success('La demande est enregistrée.')
      setStart('')
      setEnd('')
      setComment('')
      onCreated()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'La demande n’a pas pu être enregistrée. Réessayez.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Du" type="date" value={startDate} onChange={(e) => { setStart(e.target.value); if (!endDate) setEnd(e.target.value) }} />
        <Input label="Au (inclus)" type="date" value={endDate} onChange={(e) => setEnd(e.target.value)} />
      </div>
      <Select label="Type" value={type} onChange={(e) => setType(e.target.value as AbsenceType)}>
        {types.map((t) => <option key={t} value={t}>{ABSENCE_TYPE_LABELS[t]}</option>)}
      </Select>
      <Textarea label="Commentaire (facultatif)" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} />
      {error && <Alert live tone="danger">{error}</Alert>}
      <Button variant="primary" className="w-full sm:w-auto" loading={busy} onClick={() => void submit()}>{submitLabel}</Button>
    </div>
  )
}
