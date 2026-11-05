// Point d'entrée de `npm start` : force le mode production (même sans NODE_ENV), puis lance le serveur.
process.env.NODE_ENV ??= 'production'
await import('./index.ts')
