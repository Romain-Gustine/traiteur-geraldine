// Réglages du CEO : les délais modifiables sans toucher au code (6.3 et 6.7 des retours du 6 novembre).
// Les valeurs par défaut sont ici ; la table `settings` ne garde que ce que le CEO a changé.

export type SettingKey = 'modification_deadline_hours' | 'departure_lead_minutes' | 'quote_followup_days'
export type SettingDef = { key: SettingKey; label: string; hint: string; unit: string; min: number; max: number; default: number }

export const NUMBER_SETTINGS: readonly SettingDef[] = [
  { key: 'modification_deadline_hours', label: 'Modification libre d’une commande', hint: 'Plus près de l’événement, la modification demande votre accord.', unit: 'heures avant', min: 0, max: 720, default: 24 },
  { key: 'departure_lead_minutes', label: 'Départ de la cuisine centrale', hint: 'Les plats et le matériel doivent être prêts à cette heure-là.', unit: 'minutes avant le début', min: 0, max: 600, default: 90 },
  { key: 'quote_followup_days', label: 'Relance d’un client', hint: 'Date de relance proposée après l’envoi d’un devis ou une relance.', unit: 'jours après', min: 1, max: 60, default: 7 },
]

export type Settings = Record<SettingKey, number>

export function readSettings(rows: readonly { key: string; value: string }[]): Settings {
  const stored = new Map(rows.map((r) => [r.key, r.value]))
  const out = {} as Settings
  for (const d of NUMBER_SETTINGS) {
    const n = Number(stored.get(d.key))
    out[d.key] = stored.has(d.key) && Number.isInteger(n) && n >= d.min && n <= d.max ? n : d.default
  }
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
  return { ok: true, values }
}
