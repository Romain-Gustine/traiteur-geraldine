import express from 'express'
import { loadUser, sameOriginOnly } from './auth.ts'
import type { Db } from './db.ts'
import { absenceRoutes } from './routes/absences.ts'
import { assignmentRoutes } from './routes/assignments.ts'
import { authRoutes } from './routes/auth.ts'
import { changeRoutes } from './routes/changes.ts'
import { clientRoutes } from './routes/clients.ts'
import { dashboardRoutes } from './routes/dashboard.ts'
import { eventRoutes } from './routes/events.ts'
import { invoiceRoutes } from './routes/invoices.ts'
import { notificationRoutes } from './routes/notifications.ts'
import { planningRoutes } from './routes/planning.ts'
import { pricingRoutes } from './routes/pricing.ts'
import { productRoutes } from './routes/products.ts'
import { purchasingRoutes } from './routes/purchasing.ts'
import { reportRoutes } from './routes/reports.ts'
import { sessionRoutes } from './routes/session.ts'
import { sheetRoutes } from './routes/sheets.ts'

// Application Express (sans écoute réseau, pour pouvoir la tester).
export function createApp(db: Db) {
  const app = express()
  app.disable('x-powered-by')
  app.use(express.json({ limit: '100kb' }))
  app.use(sameOriginOnly)
  app.use(loadUser(db))

  app.use('/api/auth', authRoutes(db))
  app.use('/api/session', sessionRoutes(db))
  app.use('/api/clients', clientRoutes(db))
  app.use('/api/products', productRoutes(db))
  app.use('/api/pricing', pricingRoutes(db))
  app.use('/api/events', eventRoutes(db))
  app.use('/api/absences', absenceRoutes(db))
  app.use('/api/dashboard', dashboardRoutes(db))
  app.use('/api/changes', changeRoutes(db))
  app.use('/api/assignments', assignmentRoutes(db))
  app.use('/api/purchasing', purchasingRoutes(db))
  app.use('/api/reports', reportRoutes(db))
  app.use('/api/invoices', invoiceRoutes(db))
  app.use('/api/sheets', sheetRoutes(db))
  app.use('/api/planning', planningRoutes(db))
  app.use('/api/notifications', notificationRoutes(db))

  app.use('/api', (_req, res) => void res.status(404).json({ error: 'Route inconnue.' }))
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error(err)
    res.status(500).json({ error: 'Une erreur est survenue côté serveur. Réessayez ; si elle persiste, prévenez l’administrateur.' })
  })
  return app
}
