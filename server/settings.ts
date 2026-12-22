// Lecture et écriture des réglages du CEO (table settings). Les règles et valeurs par défaut sont dans src/domain/settings.ts.
import type { ResourceNeeds } from '../src/domain/feasibility.ts'
import { readSettings, type Settings } from '../src/domain/settings.ts'
import type { Db } from './db.ts'
import { audit } from './repo.ts'

export const loadSettings = (db: Db): Settings => readSettings(db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[])

export function saveSettings(db: Db, values: Partial<Settings>, userId: string): void {
  db.transaction(() => {
    const before = loadSettings(db)
    for (const [key, value] of Object.entries(values)) {
      const v = value === null ? '' : String(value)
      db.prepare('INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').run(key, v)
      audit(db, 'settings', key, null, key, before[key as keyof Settings] ?? '', v, userId)
    }
  })()
}

export function needsPer(db: Db): ResourceNeeds {
  const s = loadSettings(db)
  return { serveur: s.guests_per_serveur, cuisinier: s.guests_per_cuisinier, chauffeur: s.guests_per_chauffeur, vehicule: s.guests_per_chauffeur }
}
