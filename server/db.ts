// Accès à la base. Seul fichier à adapter pour brancher une base hébergée (ex. PostgreSQL) :
// le reste du serveur n'utilise que du SQL standard via ce petit objet.

import Database from 'better-sqlite3'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export type Db = Database.Database

const here = dirname(fileURLToPath(import.meta.url))
export const DEFAULT_DB_PATH = join(here, '..', 'data', 'traiteur.db')

// Ouvre la base ; renvoie aussi `fresh = true` si elle vient d'être créée (le seed doit alors s'exécuter).
export function openDb(path: string = DEFAULT_DB_PATH): { db: Db; fresh: boolean } {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new Database(path)
  db.pragma('foreign_keys = ON')
  if (path !== ':memory:') db.pragma('journal_mode = WAL')
  const exists = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'users'").get()
  if (!exists) db.exec(readFileSync(join(here, 'schema.sql'), 'utf8'))
  return { db, fresh: !exists }
}

export const newId = (): string => crypto.randomUUID()
export const nowIso = (): string => new Date().toISOString()
