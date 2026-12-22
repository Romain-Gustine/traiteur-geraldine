import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig } from '@playwright/test'

// Tests de bout en bout : instance SÉPARÉE (ports 5273 et 3101, base temporaire) — l'environnement de l'utilisateur
// (npm run dev : ports 5173 et 3001, data/traiteur.db) n'est jamais touché.
// Les écrans testés sont ceux de la version compilée (dist), comme en ligne : `npm run test:e2e` la compile d'abord.
const RUN = (process.env.E2E_RUN ??= String(Date.now())) // un identifiant par exécution, hérité par les processus de test
const SHIFT = Number(process.env.E2E_SHIFT ?? 0) // deux séries en parallèle : la seconde décale ses ports (npm run test:e2e)
const DB = join(tmpdir(), `traiteur-e2e-${RUN}-${SHIFT}`, 'e2e.db')
const API_PORT = String(3101 + SHIFT)
const WEB_PORT = String(5273 + SHIFT)

export default defineConfig({
  testDir: 'e2e',
  timeout: 240_000,
  expect: { timeout: 10_000 },
  workers: 1,
  fullyParallel: false,
  reporter: 'list',
  use: { baseURL: `http://localhost:${WEB_PORT}`, locale: 'fr-BE', timezoneId: 'Europe/Brussels', acceptDownloads: true, actionTimeout: 15_000, navigationTimeout: 20_000 },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'projecteur', use: { viewport: { width: 1280, height: 720 } }, testMatch: /01-captures\.spec\.ts/ },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, testMatch: /01-captures\.spec\.ts/ },
  ],
  webServer: [
    { command: 'npx tsx server/index.ts', url: `http://127.0.0.1:${API_PORT}/api/auth/me`, env: { DB_PATH: DB, API_PORT, FRONT_PORT: WEB_PORT }, reuseExistingServer: false, timeout: 60_000 },
    { command: `npx vite preview --port ${WEB_PORT} --strictPort`, url: `http://localhost:${WEB_PORT}`, env: { API_PORT }, reuseExistingServer: false, timeout: 60_000 },
  ],
})
