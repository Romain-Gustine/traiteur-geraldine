// Serveur API local. Lancé par `npm run dev` en même temps que le front.
// Au premier lancement, la base est créée et remplie avec les données fictives.

import { createApp } from './app.ts'
import { openDb } from './db.ts'
import { seed } from './seed.ts'

const PORT = Number(process.env.API_PORT ?? 3001)

// DB_PATH : base alternative (ex. instance de test sur une base temporaire, sans toucher à data/traiteur.db).
const { db, fresh } = openDb(process.env.DB_PATH)
if (fresh) {
  seed(db)
  console.log('Base créée et remplie avec les données fictives.')
}

// Écoute uniquement sur la machine locale.
createApp(db).listen(PORT, '127.0.0.1', () => console.log(`API locale prête sur http://127.0.0.1:${PORT}`))
