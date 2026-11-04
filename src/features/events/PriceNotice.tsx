import { useState } from 'react'
import { ApiError } from '../../data/http'
import { grantOverride, requestOverride, revokeOverride, type QuoteLine } from '../../data/quoteLines'
import { formatDateTime, formatEuro } from '../../domain/format'
import type { Role } from '../../domain/roles'
import { Badge, Button, Textarea, useToast } from '../../ui'

// US4B-2 / US4B-3 : signalement d'une ligne sous le prix minimum, demande et octroi de dérogation.
// Rien n'est affiché pour une ligne conforme. Les droits réels (seul admin_ceo accorde) sont contrôlés par le serveur.
export function PriceNotice({ line, role, readOnly, onChanged }: { line: QuoteLine; role: Role; readOnly: boolean; onChanged: () => void }) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const o = line.override

  if (line.priceStatus === 'ok') return null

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
      setError(e instanceof ApiError ? e.message : 'L’action a échoué. Réessayez.')
    } finally {
      setBusy(false)
    }
  }
  const grant = () => {
    if (!reason.trim()) return setError('Indiquez le motif de la dérogation.')
    void run(() => grantOverride(line.id, reason.trim()), 'La dérogation a été accordée.')
  }

  const canRequest = !readOnly && role === 'commercial' && line.priceStatus === 'below_min'
  const canGrant = !readOnly && role === 'admin_ceo'

  if (line.priceStatus === 'waived' && o) {
    const revoke = () => {
      if (!reason.trim()) return setError('Indiquez le motif du retrait.')
      void run(() => revokeOverride(line.id, reason.trim()), 'La dérogation a été retirée.')
    }
    return (
      <div className="space-y-2 md:col-span-5">
        <Badge tone="ok">{`Dérogation accordée par ${o.approvedBy ?? 'le CEO'}`}</Badge>
        <p className="text-sm text-muted">
          Prix accordé : {formatEuro(o.price)} (minimum à ce moment : {formatEuro(o.minPriceAtDecision)}){o.approvedAt ? ` · ${formatDateTime(o.approvedAt)}` : ''}. Motif : {o.reason}
        </p>
        {canGrant && !open && <Button onClick={() => setOpen(true)}>Retirer la dérogation</Button>}
        {canGrant && open && (
          <div className="max-w-xl space-y-3 rounded-ui border border-line p-4">
            <Textarea label="Motif du retrait" required hint="Ce motif sera conservé dans l’historique avec votre nom." value={reason} onChange={(e) => setReason(e.target.value)} error={error ?? undefined} />
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button variant="danger" loading={busy} onClick={revoke}>Retirer la dérogation</Button>
              <Button onClick={() => { setOpen(false); setError(null) }}>Annuler</Button>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-2 md:col-span-5">
      <div className="flex flex-wrap items-center gap-3">
        {line.priceStatus === 'requested' ? <Badge tone="warn">Dérogation demandée</Badge> : <Badge tone="danger">Sous le prix minimum</Badge>}
        <span className="text-danger">Prix inférieur au minimum de {formatEuro(line.minPrice)}</span>
      </div>
      {line.priceStatus === 'requested' && o && (
        <p className="text-sm text-muted">Demandée par {o.requestedBy ?? 'le commercial'}{o.requestedAt ? ` le ${formatDateTime(o.requestedAt)}` : ''}, en attente de la décision du CEO.</p>
      )}
      {canRequest && <Button loading={busy} onClick={() => run(() => requestOverride(line.id), 'La dérogation a été demandée au CEO.')}>Demander une dérogation</Button>}
      {canGrant && !open && <Button onClick={() => setOpen(true)}>Accorder une dérogation</Button>}
      {canGrant && open && (
        <div className="max-w-xl space-y-3 rounded-ui border border-line p-4">
          <Textarea label="Motif de la dérogation" required hint="Ce motif sera conservé dans l’historique avec votre nom." value={reason} onChange={(e) => setReason(e.target.value)} error={error ?? undefined} />
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button loading={busy} onClick={grant}>Accorder la dérogation</Button>
            <Button onClick={() => { setOpen(false); setError(null) }}>Annuler</Button>
          </div>
        </div>
      )}
      {!open && error && <p role="alert" className="text-danger">{error}</p>}
    </div>
  )
}
