import { useEffect, useState } from 'react'
import { ClipboardCheck } from 'lucide-react'
import type { EventRecord } from '../../data/events'
import { getFeasibility } from '../../data/feasibility'
import { ApiError } from '../../data/http'
import { getOrderChecks, validateOrderRequest, type OrderChecks } from '../../data/orderValidation'
import type { FeasibilityReport } from '../../domain/feasibility'
import { FEASIBILITY_CHECK_ID } from '../../domain/orderValidation'
import { Alert, Button, Disclosure, Modal, Textarea, useToast } from '../../ui'
import { useAuth } from '../auth/AuthContext'
import { FeasibilityView } from './FeasibilityView'

// « Valider la commande » (Devis → Commandé). Les contrôles sont exécutés par le serveur (src/domain/orderValidation.ts).
// La fenêtre dit d'abord ce qui bloque. Seul le CEO peut forcer un manque de ressources, avec une justification tracée.
export function ValidationModal({ eventId, open, onClose, onValidated }: { eventId: string; open: boolean; onClose: () => void; onValidated: (e: EventRecord) => void }) {
  const toast = useToast()
  const { profile } = useAuth()
  const [checks, setChecks] = useState<OrderChecks | null>(null)
  const [feasibility, setFeasibility] = useState<FeasibilityReport | null>(null)
  const [justification, setJustification] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setChecks(null)
    getOrderChecks(eventId).then(setChecks).catch(() => toast.error('Impossible de contrôler la commande. Réessayez.'))
    getFeasibility(eventId).then(setFeasibility).catch(() => setFeasibility(null))
  }, [eventId, open, toast])

  const validate = async (force?: { justification: string }) => {
    setBusy(true)
    try {
      const r = await validateOrderRequest(eventId, force)
      if (!r.ok) return setChecks(r.validation)
      toast.success(force ? 'La commande est validée par forçage : votre justification est gardée dans l’historique.' : 'La commande est validée.')
      onClose()
      onValidated(r.event)
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'La validation a échoué. Réessayez.')
    } finally {
      setBusy(false)
    }
  }
  const others = (checks?.blockers ?? []).filter((b) => b.check !== FEASIBILITY_CHECK_ID)
  const canForce = profile?.role === 'admin_ceo' && checks && !checks.ok && checks.onlyFeasibility

  return (
    <Modal open={open} wide title="Valider la commande" onClose={onClose}>
      {!checks ? <p>Contrôle en cours…</p> : (
        <div className="space-y-5">
          {checks.ok ? <Alert tone="ok" title="Tous les contrôles sont réussis">Le dossier passera au statut Commandé : la cuisine, les RH et la logistique le verront aussitôt.</Alert>
            : <p className="text-lg font-semibold">La commande ne peut pas encore être validée :</p>}
          {others.map((b) => (
            <Alert key={b.check} tone="danger" title={b.reason}>
              {b.details.length > 0 && <ul className="space-y-1">{b.details.map((d) => <li key={d}>{d}</li>)}</ul>}
            </Alert>
          ))}
          {feasibility ? <FeasibilityView report={feasibility} /> : <p>La date du dossier n’est pas encore renseignée.</p>}
          {canForce && (
            <Disclosure open summary="Forcer malgré le manque de ressources (CEO)">
              <div className="space-y-4">
                <Textarea label="Justification du forçage" required hint="Gardée dans l’historique avec votre nom. Les prix et les horaires restent contrôlés." value={justification} onChange={(e) => setJustification(e.target.value)} maxLength={500} />
                <Button variant="danger" loading={busy} disabled={justification.trim() === ''} onClick={() => void validate({ justification: justification.trim() })}>Forcer la validation</Button>
              </div>
            </Disclosure>
          )}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button onClick={onClose}>Fermer</Button>
            {checks.ok && <Button variant="primary" icon={<ClipboardCheck className="h-5 w-5" aria-hidden />} loading={busy} onClick={() => void validate()}>Confirmer la commande</Button>}
          </div>
        </div>
      )}
    </Modal>
  )
}
