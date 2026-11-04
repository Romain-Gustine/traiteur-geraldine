import { useEffect, useState } from 'react'
import { CircleAlert, ClipboardCheck } from 'lucide-react'
import { getOrderChecks, validateOrderRequest } from '../../data/orderValidation'
import { ApiError } from '../../data/http'
import type { EventRecord } from '../../data/events'
import type { OrderValidation } from '../../domain/orderValidation'
import { Badge, Button, Card, ConfirmModal, useToast } from '../../ui'

// « Valider la commande » (Devis → Commandé). Les contrôles sont exécutés par le serveur (src/domain/orderValidation.ts) ;
// ce panneau affiche en permanence ce qui bloque encore, et le résultat de la validation.
export function ValidationPanel({ eventId, refreshKey, onValidated }: { eventId: string; refreshKey: number; onValidated: (e: EventRecord) => void }) {
  const toast = useToast()
  const [checks, setChecks] = useState<OrderValidation | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    getOrderChecks(eventId).then(setChecks).catch(() => setChecks(null))
  }, [eventId, refreshKey])

  const validate = async () => {
    setConfirming(false)
    setBusy(true)
    try {
      const r = await validateOrderRequest(eventId)
      if (r.ok) {
        toast.success('La commande est validée : le dossier est passé au statut Commandé.')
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

  return (
    <Card title="Validation de la commande">
      {checks?.ok && <Badge tone="ok">Tous les contrôles sont réussis</Badge>}
      {checks && !checks.ok && (
        <div role="status" className="rounded-ui border border-danger bg-danger-bg p-4 text-danger">
          <p className="flex items-center gap-2 font-medium"><CircleAlert className="h-5 w-5" aria-hidden /> La commande ne peut pas encore être validée :</p>
          <ul className="ml-7 mt-2 list-disc space-y-2">
            {checks.blockers.map((b) => (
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
        onConfirm={validate}
        onCancel={() => setConfirming(false)}
      />
    </Card>
  )
}
