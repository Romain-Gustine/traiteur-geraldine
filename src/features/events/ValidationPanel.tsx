import { useEffect, useState } from 'react'
import { CircleAlert, ClipboardCheck, ShieldAlert } from 'lucide-react'
import { getOrderChecks, validateOrderRequest, type OrderChecks } from '../../data/orderValidation'
import { getFeasibility } from '../../data/feasibility'
import { ApiError } from '../../data/http'
import type { EventRecord } from '../../data/events'
import type { FeasibilityReport } from '../../domain/feasibility'
import { Badge, Button, Card, ConfirmModal, Textarea, useToast } from '../../ui'
import { useAuth } from '../auth/AuthContext'
import { FeasibilityView } from './FeasibilityView'

// « Valider la commande » (Devis → Commandé). Les contrôles sont exécutés par le serveur (src/domain/orderValidation.ts) ;
// ce panneau affiche en permanence l'aperçu de faisabilité (US4A) et ce qui bloque encore.
// Seul admin_ceo voit le forçage de la faisabilité, avec une justification obligatoire.
export function ValidationPanel({ eventId, refreshKey, onValidated }: { eventId: string; refreshKey: number; onValidated: (e: EventRecord) => void }) {
  const toast = useToast()
  const { profile } = useAuth()
  const [checks, setChecks] = useState<OrderChecks | null>(null)
  const [feasibility, setFeasibility] = useState<FeasibilityReport | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [justification, setJustification] = useState('')
  const [forcing, setForcing] = useState(false)

  useEffect(() => {
    getOrderChecks(eventId).then(setChecks).catch(() => setChecks(null))
    getFeasibility(eventId).then(setFeasibility).catch(() => setFeasibility(null))
  }, [eventId, refreshKey])

  const validate = async (force?: { justification: string }) => {
    setConfirming(false)
    setForcing(false)
    setBusy(true)
    try {
      const r = await validateOrderRequest(eventId, force)
      if (r.ok) {
        toast.success(force ? 'La commande est validée par forçage : la justification est enregistrée dans l’historique.' : 'La commande est validée : le dossier est passé au statut Commandé.')
        onValidated(r.event)
      } else {
        setChecks(r.validation)
        toast.error('La commande n’a pas pu être validée : voir les points bloquants.')
      }
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'La validation a échoué. Réessayez.')
    } finally {
      setBusy(false)
    }
  }

  const canForce = profile?.role === 'admin_ceo' && checks && !checks.ok && checks.onlyFeasibility
  const blockers = checks?.blockers ?? []

  return (
    <Card title="Validation de la commande">
      <div className="mb-4 space-y-2">
        <h3 className="text-xl">Faisabilité à la date</h3>
        {feasibility ? <FeasibilityView report={feasibility} /> : <p className="text-muted">La date du dossier n’est pas encore renseignée.</p>}
      </div>

      {checks?.ok && <Badge tone="ok">Tous les contrôles sont réussis</Badge>}
      {checks && !checks.ok && (
        <div role="status" className="rounded-ui border border-danger bg-danger-bg p-4 text-danger">
          <p className="flex items-center gap-2 font-medium"><CircleAlert className="h-5 w-5" aria-hidden /> La commande ne peut pas encore être validée :</p>
          <ul className="ml-7 mt-2 list-disc space-y-2">
            {blockers.map((b) => (
              <li key={b.check}>
                {b.reason}
                {b.details.length > 0 && (
                  <ul className="ml-5 mt-1 list-[circle] text-sm">
                    {b.details.map((d) => <li key={d}>{d}</li>)}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {canForce && (
        <div className="mt-4 space-y-3 rounded-ui border border-line p-4">
          <p className="flex items-center gap-2 font-medium"><ShieldAlert className="h-5 w-5" aria-hidden /> Forcer la validation (administrateur)</p>
          <p className="text-sm text-muted">Le forçage ne lève que le manque de ressources. Les prix, les horaires et le devis vide restent contrôlés. Votre justification sera conservée dans l’historique.</p>
          <Textarea label="Justification du forçage (obligatoire)" value={justification} onChange={(e) => setJustification(e.target.value)} maxLength={500} />
          <Button variant="secondary" disabled={justification.trim() === ''} onClick={() => setForcing(true)}>Forcer la validation malgré le manque</Button>
        </div>
      )}

      <div className="mt-4">
        <Button variant="primary" icon={<ClipboardCheck className="h-5 w-5" aria-hidden />} loading={busy} onClick={() => (checks?.ok ? setConfirming(true) : void validate())}>
          Valider la commande
        </Button>
      </div>
      <ConfirmModal
        open={confirming}
        title="Valider la commande ?"
        message="Le dossier passera au statut Commandé et le devis ne pourra plus être modifié ici. Cette action ne peut pas être annulée depuis cet écran."
        confirmLabel="Valider la commande"
        onConfirm={() => validate()}
        onCancel={() => setConfirming(false)}
      />
      <ConfirmModal
        open={forcing}
        title="Forcer la validation ?"
        message="Des ressources manquent à la date de l’événement. Vous prenez la responsabilité de cette décision : elle sera tracée avec votre justification."
        confirmLabel="Forcer la validation"
        danger
        onConfirm={() => validate({ justification: justification.trim() })}
        onCancel={() => setForcing(false)}
      />
    </Card>
  )
}
