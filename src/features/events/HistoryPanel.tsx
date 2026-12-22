import { useEffect, useState } from 'react'
import { listAuditForEvent, type AuditEntry } from '../../data/auditLog'
import { formatDateTime } from '../../domain/format'
import { STATUS_LABELS } from '../../domain/statuses'
import { PROPOSAL_STATUS_LABELS } from '../../domain/proposals'
import { Card, usePaged } from '../../ui'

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
  suivi_devis: 'Suivi du devis',
  archive: 'Archives',
  note: 'Note',
  proposition_rh: 'Proposition, personnel',
  proposition_logistique: 'Proposition, véhicules et matériel',
  proposition_cuisine: 'Proposition, cuisine',
}

// Historique : qui a modifié quoi, et quand (lisible par admin_ceo et commercial).
export function HistoryPanel({ eventId, refreshKey }: { eventId: string; refreshKey: number }) {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null)

  useEffect(() => {
    listAuditForEvent(eventId).then(setEntries).catch(() => setEntries([]))
  }, [eventId, refreshKey])

  // Les codes internes (« en_cours », « a_valider ») s'affichent en toutes lettres.
  const value = (v: string | null) => (v === null || v === '' ? '(vide)' : ((STATUS_LABELS as Record<string, string>)[v] ?? (PROPOSAL_STATUS_LABELS as Record<string, string>)[v] ?? v))
  const label = (f: string) => FIELD_LABELS[f] ?? (f.startsWith('controle_') ? `Contrôle « ${f.slice(9)} »` : null) ?? (f.startsWith('article_') ? `Article critique « ${f.slice(8)} »` : f)
  const visible = (entries ?? []).filter((e) => !['id', 'created_by', 'created_at', 'reference', 'event_id', 'product_id', 'position', 'updated_at'].includes(e.field))

  const { shown, more } = usePaged(visible, 10)
  return (
    <Card title="Historique">
      {entries === null ? <p>Chargement…</p> : visible.length === 0 ? <p>Aucune modification enregistrée pour l’instant.</p> : (
        <ul className="divide-y divide-line">
          {shown.map((e) => (
            <li key={e.id} className="py-2">
              <p><span className="font-semibold">{label(e.field)}</span>{(e.oldValue !== null || e.newValue !== null) && ` : ${e.oldValue !== null ? `${value(e.oldValue)} → ` : ''}${value(e.newValue)}`}</p>
              <p className="text-sm text-muted">{formatDateTime(e.changedAt)}{e.changedBy ? ` · ${e.changedBy}` : ''}</p>
            </li>
          ))}
        </ul>
      )}
      {more && <div className="mt-4">{more}</div>}
    </Card>
  )
}
