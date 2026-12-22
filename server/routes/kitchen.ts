import { Router } from 'express'
import type { NextFunction, Request, Response } from 'express'
import { todayIso } from '../../src/domain/format.ts'
import { progressOf } from '../../src/domain/kitchen.ts'
import { requireRole } from '../auth.ts'
import type { Db } from '../db.ts'
import { nowIso } from '../db.ts'
import { getEvent, titleOf } from '../eventData.ts'
import { notify, usersWithRole } from '../notify.ts'
import { dishesOf } from '../ops.ts'
import { audit } from '../repo.ts'

// 5 et 6.2 : production du jour, pour l'écran partagé de la cuisine. Aucun prix. Lecture : CEO, responsables cuisine et
// événementiel, cuisiniers. « C'est fait » et « J'ai vu » : tous sauf le responsable événementiel (il suit, il ne produit pas).
export function kitchenRoutes(db: Db) {
  const r = Router()
  r.use(requireRole('admin_ceo', 'responsable_cuisine', 'responsable_evenementiel', 'employe_terrain'))
  r.use((req: Request, res: Response, next: NextFunction) => {
    if (req.user!.role === 'employe_terrain' && req.user!.fieldSubtype !== 'cuisinier') return void res.status(403).json({ error: 'Cet écran est réservé à la cuisine.' })
    next()
  })
  const producers = requireRole('admin_ceo', 'responsable_cuisine', 'employe_terrain')

  const view = (req: Request) => {
    const day = todayIso()
    const dishes = dishesOf(db, day)
    const alerts = db
      .prepare('SELECT a.id, a.event_id, a.lines, a.created_at FROM kitchen_alerts a JOIN events e ON e.id = a.event_id WHERE a.seen_at IS NULL AND e.event_date = ? ORDER BY a.created_at')
      .all(day) as { id: string; event_id: string; lines: string; created_at: string }[]
    return {
      day, now: nowIso(), canProduce: req.user!.role !== 'responsable_evenementiel', dishes, progress: progressOf(dishes),
      alerts: alerts.map((a) => ({ id: a.id, title: titleOf(db, getEvent(db, a.event_id)!), lines: JSON.parse(a.lines) as string[], createdAt: a.created_at })),
    }
  }

  r.get('/today', (req, res) => void res.json(view(req)))

  // Un seul toucher pour « C'est fait », un seul pour « Annuler ».
  r.post('/dishes/:productId', producers, (req, res) => {
    const day = todayIso()
    const productId = String(req.params.productId)
    const dish = dishesOf(db, day).find((d) => d.productId === productId)
    if (!dish) return void res.status(404).json({ error: 'Ce plat n’est plus à produire aujourd’hui.' })
    const done = req.body?.done === true
    db.transaction(() => {
      if (done) {
        db.prepare('INSERT INTO kitchen_done (day, product_id, quantity, done_by, done_at) VALUES (?,?,?,?,?) ON CONFLICT (day, product_id) DO UPDATE SET quantity = excluded.quantity, done_by = excluded.done_by, done_at = excluded.done_at').run(day, productId, dish.total, req.user!.id, nowIso())
      } else db.prepare('DELETE FROM kitchen_done WHERE day = ? AND product_id = ?').run(day, productId)
      audit(db, 'kitchen_done', productId, null, 'production', done ? 'à faire' : 'fait', done ? `fait : ${dish.name} × ${dish.total}` : 'à faire', req.user!.id)
      const p = progressOf(dishesOf(db, day))
      if (done && p.done === p.total) notify(db, usersWithRole(db, 'responsable_cuisine', 'responsable_evenementiel').filter((u) => u !== req.user!.id), null, 'cuisine', 'Production du jour terminée', [`Les ${p.total} plats du jour sont prêts.`])
    })()
    res.json(view(req))
  })

  r.post('/alerts/:id/seen', producers, (req, res) => {
    db.prepare('UPDATE kitchen_alerts SET seen_at = ?, seen_by = ? WHERE id = ? AND seen_at IS NULL').run(nowIso(), req.user!.id, String(req.params.id))
    res.json(view(req))
  })
  return r
}
