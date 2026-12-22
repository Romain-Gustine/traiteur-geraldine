// US2 et 6.5 : rapport d'événement, incidents et photos. Règles pures : qui rédige, qui lit quoi, et ce qu'il faut pour envoyer.
import type { Role } from './roles'

export const REPORT_FIELDS = [
  { key: 'course', label: 'Déroulement', hint: 'Comment s’est passé l’événement, du début à la fin.' },
  { key: 'clientRemarks', label: 'Remarques du client', hint: 'Ce que le client a dit, en bien ou en moins bien.' },
  { key: 'gaps', label: 'Écarts constatés (quantités, horaires)', hint: 'Ce qui diffère de la commande : couverts en plus ou en moins, horaires dépassés.' },
] as const
export type ReportKey = (typeof REPORT_FIELDS)[number]['key']
export type ReportFields = Record<ReportKey, string>

export const MAX_FIELD = 4000

// US2-1 : seul le maître d'hôtel AFFECTÉ rédige le rapport, et seulement quand le dossier est En cours ou Clôturé.
export function canWriteReport(p: { role: string; assignedAsMaitreHotel: boolean; eventStatus: string; reportStatus: 'brouillon' | 'envoye' | null }): { ok: true } | { ok: false; reason: string } {
  if (p.role !== 'maitre_hotel' || !p.assignedAsMaitreHotel) // un flexi-job qui tient ce poste est traité comme maître d'hôtel par le serveur
    return { ok: false, reason: 'Seul le maître d’hôtel affecté à cet événement peut rédiger le rapport.' }
  if (p.eventStatus !== 'en_cours' && p.eventStatus !== 'cloture') return { ok: false, reason: 'Le rapport se rédige quand l’événement est démarré (En cours) ou clôturé.' }
  if (p.reportStatus === 'envoye') return { ok: false, reason: 'Le rapport a déjà été envoyé : il ne peut plus être modifié.' }
  return { ok: true }
}

// 6.5 : qui lit quoi.
//  tout      : CEO et responsable événementiel ;
//  les_siens : maître d'hôtel, pour ses événements ;
//  incidents : RH et logistique, uniquement les incidents qui les concernent ;
//  recu      : facturation, seulement le fait que le rapport est reçu ;
//  rien      : tous les autres, dont le commercial.
export type ReportAccess = 'tout' | 'les_siens' | 'incidents' | 'recu' | 'rien'
export function reportAccess(role: Role): ReportAccess {
  if (role === 'admin_ceo' || role === 'responsable_evenementiel') return 'tout'
  if (role === 'maitre_hotel') return 'les_siens'
  if (role === 'rh_logistique') return 'incidents'
  if (role === 'facturation') return 'recu'
  return 'rien'
}
export const REPORT_READERS: readonly Role[] = ['admin_ceo', 'responsable_evenementiel']

// ---------- Incidents ----------
export const INCIDENT_KINDS = ['livraison', 'materiel', 'personnel', 'cuisine', 'client', 'autre'] as const
export type IncidentKind = (typeof INCIDENT_KINDS)[number]
export const INCIDENT_KIND_LABELS: Record<IncidentKind, string> = { livraison: 'Livraison', materiel: 'Matériel', personnel: 'Personnel', cuisine: 'Cuisine', client: 'Client', autre: 'Autre' }
export const isIncidentKind = (v: unknown): v is IncidentKind => (INCIDENT_KINDS as readonly unknown[]).includes(v)
// Incidents transmis aux RH et à la logistique.
export const HR_INCIDENTS: readonly IncidentKind[] = ['livraison', 'materiel', 'personnel']
export const concernsHr = (k: IncidentKind): boolean => HR_INCIDENTS.includes(k)

// ---------- Photos ----------
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024
export const MAX_PHOTOS = 6
export const PHOTO_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const
export type PhotoType = keyof typeof PHOTO_TYPES

// Le type est reconnu d'après le CONTENU du fichier (premiers octets), jamais d'après son nom ou ce qu'annonce le navigateur.
export function detectPhotoType(b: Uint8Array): PhotoType | null {
  const is = (at: number, ...v: number[]) => v.every((x, i) => b[at + i] === x)
  if (is(0, 0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (is(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png'
  if (is(0, 0x52, 0x49, 0x46, 0x46) && is(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp'
  return null
}

// US2-3 : « Envoyer le rapport » exige au moins le déroulement.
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
