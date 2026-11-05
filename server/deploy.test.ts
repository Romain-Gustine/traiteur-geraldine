// Déploiement : sonde de santé et service du front compilé (index.html pour toute route hors /api).
import { mkdtempSync, writeFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { createApp } from './app.ts'
import { openDb } from './db.ts'

const dir = mkdtempSync(join(tmpdir(), 'traiteur-dist-'))
writeFileSync(join(dir, 'index.html'), '<!doctype html><title>front</title>')
const server = createApp(openDb(':memory:').db, { staticDir: dir }).listen(0, '127.0.0.1')
const url = (p: string) => `http://127.0.0.1:${(server.address() as AddressInfo).port}${p}`
afterAll(() => void server.close())

describe('déploiement', () => {
  it('GET /api/health répond sans session', async () => {
    const res = await fetch(url('/api/health'))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ status: 'ok' })
  })
  it('une route du front (lien direct, F5) renvoie index.html', async () => {
    const res = await fetch(url('/dossiers/abc'))
    expect(res.status).toBe(200)
    expect(await res.text()).toContain('<title>front</title>')
  })
  it('une route /api inconnue reste une 404 JSON', async () => {
    const res = await fetch(url('/api/inconnu'))
    expect(res.status).toBe(404)
    expect((await res.json()).error).toBeDefined()
  })
})
