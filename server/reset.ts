// npm run reset : supprime la base locale et la recrée avec les données fictives.
// Arrêtez `npm run dev` avant (Windows verrouille le fichier de base tant que l'API tourne).

import { rmSync } from 'node:fs'
import { DEFAULT_DB_PATH, openDb } from './db.ts'
import { seed } from './seed.ts'

for (const suffix of ['', '-wal', '-shm']) {
  try {
    rmSync(DEFAULT_DB_PATH + suffix, { force: true })
  } catch {
    console.error('Impossible de supprimer la base : arrêtez d’abord `npm run dev`, puis relancez `npm run reset`.')
    process.exit(1)
  }
}
const { db } = openDb()
seed(db)
db.close()
console.log('Base réinitialisée avec les données fictives.')
