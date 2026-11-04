import { useEffect, useState } from 'react'
import { listAuditForEvent, type AuditEntry } from '../../data/auditLog'
import { formatDateTime } from '../../domain/format'
import { Card } from '../../ui'

const FIELD_LABELS: Record<string, string> = {
  status: 'Statut',
  client_id: 'Client',
  event_date: 'Date',
  start_time: 'Heure de début',
  end_time: 'Heure de fin',
  location: 'Lieu',
  guest_count: 'Nombre de personnes',
  service_type: 'Type de prestation',
  notes: 'Remarques',
  onsite_contact: 'Contact sur place',
  '(création)': 'Création',
  '(suppression)': 'Suppression',
  quantity: 'Quantité (ligne de devis)',
  label: 'Libellé (ligne de devis)',
  unit_price: 'Prix unitaire (ligne de devis)',
  derogation: 'Dérogation de prix',
  forcage_faisabilite: 'Forçage de la faisabilité',
  demande_modification: 'Demande de modification',
  affectation: 'Affectation',
  facturation: 'Facturation',
  besoin_serveur: 'Besoin en serveurs',
  besoin_cuisinier: 'Besoin en cuisiniers',
  besoin_chauffeur: 'Besoin en chauffeurs',
  besoin_vehicule: 'Besoin en véhicules',
}

// Historique : qui a modifié quoi, et quand (lisible par admin_ceo et commercial).
export function HistoryPanel({ eventId, refreshKey }: { eventId: string; refreshKey: number }) {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null)

  useEffect(() => {
    listAuditForEvent(eventId).then(setEntries).catch(() => setEntries([]))
  }, [eventId, refreshKey])

  const label = (f: string) => FIELD_LABELS[f] ?? (f.startsWith('article_') ? `Article critique « ${f.slice(8)} »` : f)
  const visible = (entries ?? []).filter((e) => !['id', 'created_by', 'created_at', 'reference', 'event_id', 'product_id', 'position', 'updated_at'].includes(e.field))

  return (
    <Card title="Historique des modifications">
      {entries === null ? (
        <p className="text-muted">Chargement…</p>
      ) : visible.length === 0 ? (
        <p className="text-muted">Aucune modification enregistrée pour l’instant.</p>
      ) : (
        <ul className="divide-y divide-line text-sm">
          {visible.map((e) => (
            <li key={e.id} className="py-2">
              <span className="text-muted">{formatDateTime(e.changedAt)}{e.changedBy ? ` · ${e.changedBy}` : ''}</span> — <span className="font-medium">{label(e.field)}</span>
              {e.oldValue !== null || e.newValue !== null ? (
                <span> : {e.oldValue ?? '(vide)'} → {e.newValue ?? '(vide)'}</span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
