import { Router } from 'express'
import { ALL_ROLES, requireRole } from '../auth.ts'
import type { Db } from '../db.ts'
import { nowIso } from '../db.ts'

// Chaque utilisateur ne lit et ne modifie QUE ses propres notifications.
export function notificationRoutes(db: Db) {
  const r = Router()
  r.use(requireRole(...ALL_ROLES))

  r.get('/', (req, res) => {
    const rows = db
      .prepare('SELECT id, event_id, kind, title, body, created_at, read_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 100')
      .all(req.user!.id) as { id: string; event_id: string | null; kind: string; title: string; body: string; created_at: string; read_at: string | null }[]
    const unread = (db.prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL').get(req.user!.id) as { n: number }).n
    res.json({ unread, items: rows.map((n) => ({ id: n.id, eventId: n.event_id, kind: n.kind, title: n.title, lines: n.body.split('\n'), createdAt: n.created_at, read: n.read_at !== null })) })
  })

  r.post('/read-all', (req, res) => {
    db.prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL').run(nowIso(), req.user!.id)
    res.json({ ok: true })
  })

  r.post('/:id/read', (req, res) => {
    const info = db.prepare('UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE id = ? AND user_id = ?').run(nowIso(), req.params.id, req.user!.id)
    if (info.changes === 0) return void res.status(404).json({ error: 'Notification introuvable.' })
    res.json({ ok: true })
  })

  return r
}
