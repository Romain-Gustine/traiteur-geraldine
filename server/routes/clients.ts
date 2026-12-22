import { Router } from 'express'
import { isClientSource, sourceStats } from '../../src/domain/clientSources.ts'
import { isValidEmail } from '../../src/domain/eventRules.ts'
import type { Db } from '../db.ts'
import { newId, nowIso } from '../db.ts'
import { MANAGERS, requireRole } from '../auth.ts'

type Row = { id: string; last_name: string; first_name: string; company: string | null; phone: string | null; email: string | null; source: string | null }
const toClient = (r: Row) => ({ id: r.id, lastName: r.last_name, firstName: r.first_name, company: r.company, phone: r.phone, email: r.email, source: r.source })

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)

// Validation commune création / modification. Renvoie les champs propres ou un message d'erreur.
function parse(body: Record<string, unknown>): { ok: true; v: { last: string; first: string; company: string | null; phone: string | null; email: string | null; source: string | null } } | { ok: false; error: string } {
  const last = text(body.lastName)
  const first = text(body.firstName)
  const email = text(body.email)
  if (!last || !first) return { ok: false, error: 'Le nom et le prénom du client sont obligatoires.' }
  if (email && !isValidEmail(email)) return { ok: false, error: 'Cette adresse e-mail semble incomplète.' }
  const source = text(body.source)
  if (source && !isClientSource(source)) return { ok: false, error: 'Cette origine n’existe pas.' }
  return { ok: true, v: { last, first, company: text(body.company), phone: text(body.phone), email: email?.toLowerCase() ?? null, source } }
}

// Clients : réservés à admin_ceo et commercial (US12).
export function clientRoutes(db: Db) {
  const r = Router()
  r.use(requireRole(...MANAGERS))

  r.get('/', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : ''
    const like = `%${q}%`
    const rows = (q
      ? db.prepare(`SELECT * FROM clients WHERE lower(last_name) LIKE ? OR lower(first_name) LIKE ? OR lower(coalesce(company,'')) LIKE ? OR lower(coalesce(email,'')) LIKE ? ORDER BY last_name LIMIT 20`).all(like, like, like, like)
      : db.prepare('SELECT * FROM clients ORDER BY last_name LIMIT 20').all()) as Row[]
    res.json(rows.map(toClient))
  })

  // 6.7 : statistiques simples par canal (« Comment nous avez-vous connus ? »).
  r.get('/sources', (_req, res) => {
    const clients = db.prepare('SELECT id, source FROM clients').all() as { id: string; source: string | null }[]
    const files = db.prepare('SELECT client_id AS clientId, status FROM events').all() as { clientId: string | null; status: string }[]
    res.json(sourceStats(clients, files))
  })

  r.get('/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM clients WHERE id = ?').get(req.params.id) as Row | undefined
    if (!row) return void res.status(404).json({ error: 'Client introuvable.' })
    res.json(toClient(row))
  })

  r.post('/', (req, res) => {
    const p = parse(req.body ?? {})
    if (!p.ok) return void res.status(422).json({ error: p.error })
    if (p.v.email && db.prepare('SELECT 1 FROM clients WHERE email = ?').get(p.v.email)) {
      return void res.status(409).json({ error: 'Un client avec cette adresse e-mail existe déjà : recherchez-le plutôt que d’en créer un nouveau.' })
    }
    const id = newId()
    db.prepare('INSERT INTO clients (id, last_name, first_name, company, phone, email, source, created_at) VALUES (?,?,?,?,?,?,?,?)').run(id, p.v.last, p.v.first, p.v.company, p.v.phone, p.v.email, p.v.source, nowIso())
    res.status(201).json(toClient(db.prepare('SELECT * FROM clients WHERE id = ?').get(id) as Row))
  })

  r.put('/:id', (req, res) => {
    const p = parse(req.body ?? {})
    if (!p.ok) return void res.status(422).json({ error: p.error })
    const info = db.prepare('UPDATE clients SET last_name=?, first_name=?, company=?, phone=?, email=?, source=? WHERE id=?').run(p.v.last, p.v.first, p.v.company, p.v.phone, p.v.email, p.v.source, req.params.id)
    if (info.changes === 0) return void res.status(404).json({ error: 'Client introuvable.' })
    res.json({ ok: true })
  })

  return r
}
