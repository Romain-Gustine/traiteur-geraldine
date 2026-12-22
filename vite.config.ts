/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const api = { '/api': `http://127.0.0.1:${process.env.API_PORT ?? 3001}` }

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Le front appelle /api ; en développement, Vite relaie vers l'API locale (même origine, cookie de session simple).
  server: { proxy: api },
  preview: { proxy: api },
  test: { include: ['src/**/*.test.ts', 'server/**/*.test.ts'], environment: 'node' },
})
