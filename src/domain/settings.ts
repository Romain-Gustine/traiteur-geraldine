// Réglages du CEO (6.4, 6.5, 6.6 des retours du 4 décembre) : délais, seuils et règles modifiables sans toucher au code.
// Les valeurs par défaut sont ici ; la table `settings` ne garde que ce que le CEO a changé.

export type NumberSettingKey =
  | 'modification_deadline_days'
  | 'small_guests_max'
  | 'small_material_max'
  | 'guests_per_serveur'
  | 'guests_per_cuisinier'
  | 'guests_per_chauffeur'
  | 'kitchen_lead_minutes'
  | 'quote_followup_days'

export type SettingDef = { key: NumberSettingKey; group: 'modifications' | 'propositions' | 'devis'; label: string; hint: string; unit: string; min: number; max: number; default: number }

export const NUMBER_SETTINGS: readonly SettingDef[] = [
  { key: 'modification_deadline_days', group: 'modifications', label: 'Délai de modification libre', hint: 'Plus près de l’événement, une modification importante demande un accord.', unit: 'jours avant', min: 0, max: 60, default: 7 },
  { key: 'small_guests_max', group: 'modifications', label: 'Petite modification : personnes', hint: 'Jusqu’à cet écart, accepté sans intervention, même hors délai.', unit: 'personnes', min: 0, max: 200, default: 5 },
  { key: 'small_material_max', group: 'modifications', label: 'Petite modification : matériel', hint: 'Jusqu’à ce nombre par article, accepté sans intervention. Au-dessus, le CEO est alerté.', unit: 'pièces', min: 0, max: 500, default: 15 },
  { key: 'guests_per_serveur', group: 'propositions', label: 'Un serveur pour', hint: 'Règle de calcul de la proposition RH.', unit: 'personnes', min: 5, max: 200, default: 25 },
  { key: 'guests_per_cuisinier', group: 'propositions', label: 'Un cuisinier pour', hint: 'Règle de calcul de la proposition RH.', unit: 'personnes', min: 5, max: 200, default: 40 },
  { key: 'guests_per_chauffeur', group: 'propositions', label: 'Un chauffeur et un véhicule pour', hint: 'Règle de calcul de la proposition logistique.', unit: 'personnes', min: 10, max: 500, default: 150 },
  { key: 'kitchen_lead_minutes', group: 'propositions', label: 'Cuisine prête avant le début', hint: 'Heure de fin de préparation proposée à la cuisine.', unit: 'minutes', min: 0, max: 600, default: 90 },
  { key: 'quote_followup_days', group: 'devis', label: 'Relance d’un devis envoyé', hint: 'Date de relance proposée quand un devis est envoyé.', unit: 'jours après', min: 1, max: 60, default: 7 },
]

// Rôle à qui le CEO peut déléguer l'accord des modifications hors délai (vide = le CEO seul).
export const DELEGATE_ROLES = ['responsable_evenementiel', 'commercial'] as const
export type DelegateRole = (typeof DELEGATE_ROLES)[number]

export type Settings = Record<NumberSettingKey, number> & { change_approver_role: DelegateRole | null }

export function readSettings(rows: readonly { key: string; value: string }[]): Settings {
  const stored = new Map(rows.map((r) => [r.key, r.value]))
  const out = {} as Settings
  for (const d of NUMBER_SETTINGS) {
    const n = Number(stored.get(d.key))
    out[d.key] = stored.has(d.key) && Number.isInteger(n) && n >= d.min && n <= d.max ? n : d.default
  }
  const role = stored.get('change_approver_role')
  out.change_approver_role = (DELEGATE_ROLES as readonly string[]).includes(role ?? '') ? (role as DelegateRole) : null
  return out
}

export const DEFAULT_SETTINGS: Settings = readSettings([])

export type SettingsCheck = { ok: true; values: Partial<Settings> } | { ok: false; reason: string }

export function checkSettings(input: Record<string, unknown>): SettingsCheck {
  const values: Partial<Settings> = {}
  for (const d of NUMBER_SETTINGS) {
    if (input[d.key] === undefined) continue
    const n = Number(input[d.key])
    if (input[d.key] === '' || !Number.isInteger(n) || n < d.min || n > d.max) return { ok: false, reason: `« ${d.label} » : indiquez un nombre entier entre ${d.min} et ${d.max}.` }
    values[d.key] = n
  }
  if (input.change_approver_role !== undefined) {
    const r = input.change_approver_role
    if (r !== null && r !== '' && !(DELEGATE_ROLES as readonly unknown[]).includes(r)) return { ok: false, reason: 'Ce rôle ne peut pas recevoir la délégation.' }
    values.change_approver_role = (r || null) as DelegateRole | null
  }
  return { ok: true, values }
}

// 6.4 : qui peut accepter ou refuser une demande de modification.
export const canDecideChanges = (role: string, s: Pick<Settings, 'change_approver_role'>): boolean => role === 'admin_ceo' || role === s.change_approver_role
