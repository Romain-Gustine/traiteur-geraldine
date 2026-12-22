import type { EventRecord } from '../../data/events'
import { daysBetween } from '../../domain/dates'
import { REQUIRED_FIELD_LABELS, type RequiredField } from '../../domain/eventRules'

// « Prochaine action » de l'en-tête du dossier : une phrase courte, selon l'état du dossier.
export function nextStep(e: EventRecord | null, missing: readonly RequiredField[], today: string): string {
  if (!e || e.status === 'demande') {
    if (e?.followUpDue) return 'Relancez le client : la date de relance est atteinte'
    return missing.length > 0 ? `À compléter : ${missing.map((f) => REQUIRED_FIELD_LABELS[f].toLowerCase()).join(', ')}` : 'La demande est complète : préparez le devis'
  }
  if (e.status === 'devis') {
    const s = e.quote.state
    return s === 'a_envoyer' ? 'Complétez le menu, puis envoyez le devis au client' : s === 'a_relancer' ? 'Relancez le client : la date de relance est atteinte' : s === 'envoye' ? 'En attente de la réponse du client' : 'Le client a accepté : validez la commande'
  }
  if (e.status === 'commande') {
    const d = e.eventDate ? daysBetween(today, e.eventDate) : 0
    return d < 0 ? 'La date est passée : démarrez puis clôturez l’événement' : d === 0 ? (e.departedAt ? 'C’est aujourd’hui : la livraison est partie' : 'C’est aujourd’hui : vérifiez les listes de départ') : d === 1 ? 'C’est demain' : `Dans ${d} jours`
  }
  if (e.status === 'en_cours') return 'L’événement est en cours'
  if (e.status === 'refuse') return e.archived ? 'Dossier archivé' : 'Le client a refusé : dossier clos'
  return `Facture ${e.invoiceNumber ?? ''} générée${e.archived ? ', dossier archivé' : ''}`
}
