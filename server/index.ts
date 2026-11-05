// Serveur de l'application. Deux usages :
//  - développement (`npm run dev`) : API seule sur 127.0.0.1:3001, le front est servi par Vite ;
//  - production (`npm start`, via start.ts) : écoute sur $PORT / 0.0.0.0 et sert aussi le front compilé (dist).

import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApp } from './app.ts'
import { openDb } from './db.ts'
import { seed } from './seed.ts'

const production = process.env.NODE_ENV === 'production'
const PORT = Number(process.env.PORT ?? process.env.API_PORT ?? 3001)
const HOST = production ? '0.0.0.0' : '127.0.0.1' // en local, l'API n'écoute que sur la machine

// DB_PATH : base alternative (hébergeur, instance de test sur une base temporaire). Base vide → schéma + données fictives.
const { db, fresh } = openDb(process.env.DB_PATH)
const empty = fresh || (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n === 0
if (empty) {
  seed(db)
  console.log('Base créée et remplie avec les données fictives.')
}

const staticDir = production ? join(dirname(fileURLToPath(import.meta.url)), '..', 'dist') : undefined
createApp(db, { staticDir }).listen(PORT, HOST, () => console.log(`Serveur prêt sur http://${HOST}:${PORT}`))
