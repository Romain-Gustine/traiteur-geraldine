import { useState } from 'react'
import { ApiError } from '../../data/http'
import { grantOverride, requestOverride, revokeOverride, type QuoteLine } from '../../data/quoteLines'
import { formatDateTime, formatEuro } from '../../domain/format'
import { isOffered } from '../../domain/margin'
import type { Role } from '../../domain/roles'
import { Alert, Button, Modal, Textarea, useToast } from '../../ui'

// US4B-2 / US4B-3 / 6.6 : dérogation PAR LIGNE (prix sous le minimum, ou ligne offerte). Demandée par le commercial, accordée
// par le CEO. Rien n'est affiché pour une ligne conforme. Les droits réels sont contrôlés par le serveur.
export function PriceNotice({ line, role, readOnly, onChanged }: { line: QuoteLine; role: Role; readOnly: boolean; onChanged: () => void }) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const o = line.override
  if (line.priceStatus === 'ok') return null

  const waived = line.priceStatus === 'waived' && o
  const offered = isOffered(line)
  const run = async (action: () => Promise<void>, done: string) => {
    setBusy(true)
    try {
      await action()
      toast.success(done)
      setOpen(false)
      setReason('')
      setError(null)
      onChanged()
    } catch (e) {
      const m = e instanceof ApiError ? e.message : 'L’action a échoué. Réessayez.'
      if (open) setError(m)
      else toast.error(m)
    } finally {
      setBusy(false)
    }
  }
  const decide = () => {
    if (!reason.trim()) return setError('Indiquez le motif.')
    void (waived ? run(() => revokeOverride(line.id, reason.trim()), 'La dérogation a été retirée.') : run(() => grantOverride(line.id, reason.trim()), 'La dérogation a été accordée.'))
  }
  const canGrant = !readOnly && role === 'admin_ceo'
  const title = waived
    ? offered ? `Offert, avec l’accord de ${o.approvedBy ?? 'la direction'}` : `Dérogation accordée par ${o.approvedBy ?? 'le CEO'}`
    : line.priceStatus === 'requested' ? (offered ? 'Ligne offerte : accord demandé au CEO' : 'Dérogation demandée')
    : offered ? 'Ligne offerte : accord du CEO nécessaire' : `Prix inférieur au minimum de ${formatEuro(line.minPrice)}`

  return (
    <Alert tone={waived ? 'ok' : line.priceStatus === 'requested' ? 'warn' : 'danger'} title={title} className="mt-2">
      {waived && <p className="text-sm">Motif : {o.reason}{o.approvedAt ? ` (${formatDateTime(o.approvedAt)})` : ''}</p>}
      {line.priceStatus === 'requested' && o && <p className="text-sm">Par {o.requestedBy ?? 'le commercial'}{o.requestedAt ? `, le ${formatDateTime(o.requestedAt)}` : ''}. {!offered && `Minimum : ${formatEuro(line.minPrice)}.`}</p>}
      {!readOnly && role === 'commercial' && line.priceStatus === 'below_min' && <Button className="mt-2" loading={busy} onClick={() => void run(() => requestOverride(line.id), 'La dérogation a été demandée au CEO.')}>Demander une dérogation</Button>}
      {canGrant && <Button className="mt-2" onClick={() => setOpen(true)}>{waived ? 'Retirer la dérogation' : 'Accorder une dérogation'}</Button>}
      <Modal open={open} title={waived ? 'Retirer la dérogation ?' : 'Accorder une dérogation ?'} onClose={() => { setOpen(false); setError(null) }}>
        <div className="space-y-4">
          <p>« {line.label} » à {offered ? '0 € (offert)' : formatEuro(line.unitPrice)}{!offered && ` au lieu d’un minimum de ${formatEuro(line.minPrice)}`}.</p>
          <Textarea label={waived ? 'Motif du retrait' : 'Motif de la dérogation'} required hint="Gardé dans l’historique avec votre nom." value={reason} onChange={(e) => setReason(e.target.value)} error={error ?? undefined} />
          <Button variant={waived ? 'danger' : 'primary'} className="w-full" loading={busy} onClick={decide}>{waived ? 'Retirer la dérogation' : 'Accorder la dérogation'}</Button>
        </div>
      </Modal>
    </Alert>
  )
}
