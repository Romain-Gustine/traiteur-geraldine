import { useState } from 'react'
import { ApiError } from '../../data/http'
import { grantOverride, requestOverride, revokeOverride, type QuoteLine } from '../../data/quoteLines'
import { formatDateTime, formatEuro } from '../../domain/format'
import { OVERRIDE_KINDS, OVERRIDE_KIND_LABELS, type OverrideKind } from '../../domain/pricing'
import type { Role } from '../../domain/roles'
import { Alert, Button, Modal, Select, Textarea, useToast } from '../../ui'

// US4B-2 / US4B-3 / 6.3 : dérogation de prix, directement sous la ligne du devis. Le commercial la demande avec sa raison et un
// motif ; le CEO seul l'accorde. Rien n'est affiché pour une ligne conforme. Les droits réels sont contrôlés par le serveur.
export function PriceNotice({ line, customer, role, readOnly, onChanged }: { line: QuoteLine; customer: string; role: Role; readOnly: boolean; onChanged: () => void }) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<OverrideKind>('cadeau')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const o = line.override
  if (line.priceStatus === 'ok') return null

  const waived = line.priceStatus === 'waived' && o
  const isCeo = role === 'admin_ceo'
  const action = waived ? 'retirer' : isCeo ? 'accorder' : 'demander'
  const TITLE = { retirer: 'Retirer la dérogation', accorder: 'Accorder la dérogation', demander: 'Demander une dérogation' }[action]
  const DONE = { retirer: 'La dérogation a été retirée.', accorder: 'La dérogation a été accordée.', demander: 'La demande est envoyée au CEO.' }[action]
  const canAct = !readOnly && (isCeo || line.priceStatus === 'below_min')

  const close = () => {
    setOpen(false)
    setError(null)
  }
  const send = async () => {
    const text = reason.trim()
    if (!text) return setError('Indiquez le motif.')
    setBusy(true)
    try {
      await (action === 'retirer' ? revokeOverride(line.id, text) : action === 'accorder' ? grantOverride(line.id, text) : requestOverride(line.id, kind, text))
      toast.success(DONE)
      close()
      setReason('')
      onChanged()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'L’action a échoué. Réessayez.')
    } finally {
      setBusy(false)
    }
  }

  const title = waived ? `Dérogation accordée par ${o.approvedBy ?? 'le CEO'}` : line.priceStatus === 'requested' ? 'Dérogation demandée au CEO' : `Prix inférieur au minimum de ${formatEuro(line.minPrice)}`
  return (
    <Alert tone={waived ? 'ok' : line.priceStatus === 'requested' ? 'warn' : 'danger'} title={title} className="mt-2">
      {waived && <p>Motif : {o.reason}{o.approvedAt ? ` (${formatDateTime(o.approvedAt)})` : ''}</p>}
      {line.priceStatus === 'requested' && o && <p>{o.kind ? `${o.kind} : ` : ''}{o.requestReason ?? ''} ({o.requestedBy ?? 'commercial'}{o.requestedAt ? `, ${formatDateTime(o.requestedAt)}` : ''})</p>}
      {line.refusal && <p>Dernière demande refusée par le CEO : {line.refusal}</p>}
      {canAct && <Button className="mt-2" onClick={() => setOpen(true)}>{TITLE}{action === 'demander' ? '' : '…'}</Button>}
      <Modal open={open} title={TITLE} onClose={close}>
        <div className="space-y-4">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 rounded-ui bg-tint p-4">
            <div className="col-span-2"><dt className="text-sm">Client</dt><dd className="font-semibold">{customer || 'À choisir'}</dd></div>
            <div className="col-span-2"><dt className="text-sm">Produit</dt><dd className="font-semibold">{line.label}</dd></div>
            <div><dt className="text-sm">Prix proposé</dt><dd className="font-semibold tabular-nums">{formatEuro(line.unitPrice)}</dd></div>
            <div><dt className="text-sm">Prix minimum</dt><dd className="font-semibold tabular-nums">{formatEuro(line.minPrice)}</dd></div>
          </dl>
          {action === 'demander' && (
            <Select label="Raison" value={kind} onChange={(e) => setKind(e.target.value as OverrideKind)}>
              {OVERRIDE_KINDS.map((k) => <option key={k} value={k}>{OVERRIDE_KIND_LABELS[k]}</option>)}
            </Select>
          )}
          <Textarea label="Motif" required hint={action === 'demander' ? 'Le CEO le lit avant de décider.' : 'Gardé dans l’historique avec votre nom.'} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} error={error ?? undefined} />
          <Button variant={waived ? 'danger' : 'primary'} className="w-full" loading={busy} onClick={() => void send()}>{action === 'demander' ? 'Envoyer la demande au CEO' : TITLE}</Button>
        </div>
      </Modal>
    </Alert>
  )
}
