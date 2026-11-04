// US2 : rapport d'événement. Règles pures : qui peut le rédiger, quand, et ce qu'il faut pour l'envoyer.

export const REPORT_FIELDS = [
  { key: 'course', label: 'Déroulement', hint: 'Comment s’est passé l’événement, du début à la fin.' },
  { key: 'incidents', label: 'Incidents', hint: 'Retards, casse, problème de matériel, de personnel…' },
  { key: 'clientRemarks', label: 'Remarques du client', hint: 'Ce que le client a dit, en bien ou en moins bien.' },
  { key: 'gaps', label: 'Écarts constatés (quantités, horaires)', hint: 'Ce qui diffère du devis : couverts en plus ou en moins, horaires dépassés.' },
] as const
export type ReportKey = (typeof REPORT_FIELDS)[number]['key']
export type ReportFields = Record<ReportKey, string>

export const MAX_FIELD = 4000

// US2-1 : seul le maître d'hôtel AFFECTÉ rédige le rapport, et seulement quand le dossier est En cours ou Clôturé.
export function canWriteReport(p: { role: string; assignedAsMaitreHotel: boolean; eventStatus: string; reportStatus: 'brouillon' | 'envoye' | null }): { ok: true } | { ok: false; reason: string } {
  if (p.role !== 'maitre_hotel' || !p.assignedAsMaitreHotel) return { ok: false, reason: 'Seul le maître d’hôtel affecté à cet événement peut rédiger le rapport.' }
  if (p.eventStatus !== 'en_cours' && p.eventStatus !== 'cloture') return { ok: false, reason: 'Le rapport se rédige quand l’événement est démarré (En cours) ou clôturé.' }
  if (p.reportStatus === 'envoye') return { ok: false, reason: 'Le rapport a déjà été envoyé : il ne peut plus être modifié.' }
  return { ok: true }
}

// US2-3 : lecture du rapport envoyé par les rôles de bureau.
export const REPORT_READERS = ['commercial', 'rh_logistique', 'admin_ceo', 'facturation'] as const

// US2-3 : « Envoyer le rapport » exige au moins le déroulement (un rapport vide n'aurait aucune valeur pour la facturation).
export function checkReportSendable(f: Partial<ReportFields>): { ok: true } | { ok: false; reason: string } {
  if (!(f.course ?? '').trim()) return { ok: false, reason: 'Décrivez au moins le déroulement de l’événement avant d’envoyer le rapport.' }
  return { ok: true }
}

export function checkReportFields(f: Partial<Record<ReportKey, unknown>>): { ok: true } | { ok: false; reason: string } {
  for (const { key, label } of REPORT_FIELDS) {
    const v = f[key]
    if (v !== undefined && v !== null && typeof v !== 'string') return { ok: false, reason: `${label} : texte attendu.` }
    if (typeof v === 'string' && v.length > MAX_FIELD) return { ok: false, reason: `${label} est trop long (${MAX_FIELD} caractères au maximum).` }
  }
  return { ok: true }
}
