import { Router, type Request, type Response } from 'express'
import { todayIso } from '../../src/domain/format.ts'
import { checkClose, checkStart, type EventStatus } from '../../src/domain/statuses.ts'
import { ALL_ROLES, requireRole } from '../auth.ts'
import type { Db } from '../db.ts'
import { nowIso } from '../db.ts'
import { assignmentsOf, getEvent, menuOf, titleOf, type EventRow } from '../eventData.ts'
import { notify, usersWithRole } from '../notify.ts'
import { issueInvoice } from '../invoicing.ts'
import { departureOf } from '../ops.ts'
import { audit } from '../repo.ts'

const VISIBLE = ['commande', 'en_cours', 'cloture']

// US1 : fiche événement simplifiée, en LECTURE SEULE, mise à jour en temps réel. La requête ne lit jamais les tables de prix
// (quote_line_prices, product_prices) : aucun champ financier n'existe dans la réponse, pour aucun rôle.
// Les employés de terrain ne voient que les fiches des événements où ils sont affectés.
export function sheetRoutes(db: Db) {
  const r = Router()
  r.use(requireRole(...ALL_ROLES))

  const isAssigned = (userId: string, eventId: string) => Boolean(db.prepare('SELECT 1 FROM assignments WHERE event_id = ? AND user_id = ?').get(eventId, userId))
  const isAssignedMaitre = (userId: string, eventId: string) => Boolean(db.prepare("SELECT 1 FROM assignments WHERE event_id = ? AND user_id = ? AND role_on_event = 'maitre_hotel'").get(eventId, userId))

  // Charge l'événement si le rôle a le droit de le lire ; sinon répond directement.
  function readable(req: Request, res: Response): EventRow | null {
    const e = getEvent(db, String(req.params.id))
    if (!e || !VISIBLE.includes(e.status)) {
      res.status(404).json({ error: 'Cette fiche est introuvable : l’événement n’est pas encore commandé.' })
      return null
    }
    // 6.1 et 6.6 : un cuisinier ne voit aucun événement ; pour un chauffeur, un événement est une livraison (« Ma tournée du jour »).
    const drives = () => Boolean(db.prepare("SELECT 1 FROM assignments WHERE event_id = ? AND user_id = ? AND role_on_event = 'chauffeur'").get(e.id, req.user!.id))
    if (req.user!.fieldSubtype === 'cuisinier' || req.user!.fieldSubtype === 'chauffeur' || (req.user!.fieldSubtype === 'flexi_job' && drives())) {
      res.status(403).json({ error: 'La fiche d’un événement est réservée à l’équipe présente sur place.' })
      return null
    }
    if (req.user!.role === 'employe_terrain' && !isAssigned(req.user!.id, e.id)) {
      res.status(403).json({ error: 'Vous n’êtes pas affecté à cet événement : sa fiche ne vous est pas accessible.' })
      return null
    }
    return e
  }

  const actionsFor = (e: EventRow, req: Request) => {
    const user = req.user!
    const assignedMaitre = isAssignedMaitre(user.id, e.id)
    const start = checkStart({ role: user.role, assignedAsMaitreHotel: assignedMaitre, status: e.status as EventStatus, eventDate: e.event_date, today: todayIso() })
    const close = checkClose({ role: user.role, assignedAsMaitreHotel: assignedMaitre, status: e.status as EventStatus })
    return { canStart: start.ok, canClose: close.ok, assignedMaitreHotel: assignedMaitre }
  }

  r.get('/:id', (req, res) => {
    const e = readable(req, res)
    if (!e) return
    const a = assignmentsOf(db, e.id)
    res.json({
      id: e.id,
      reference: e.reference,
      status: e.status,
      title: titleOf(db, e),
      serviceType: e.service_type,
      eventDate: e.event_date,
      startTime: e.start_time,
      endTime: e.end_time,
      location: e.location,
      guestCount: e.guest_count,
      notes: e.notes,
      onsiteContact: e.onsite_contact,
      menu: menuOf(db, e.id),
      staff: a.filter((x) => x.userId).map((x) => ({ name: x.name!, role: x.role! })),
      vehicles: a.filter((x) => x.vehicleId).map((x) => ({ name: x.vehicleName!, plate: x.plate! })),
      departure: { time: departureOf(db, e.start_time), departedAt: e.departed_at, note: e.departure_note },
      actions: actionsFor(e, req),
    })
  })

  // Démarrer l'événement (Commandé → En cours).
  r.post('/:id/start', (req, res) => {
    const e = readable(req, res)
    if (!e) return
    const check = checkStart({ role: req.user!.role, assignedAsMaitreHotel: isAssignedMaitre(req.user!.id, e.id), status: e.status as EventStatus, eventDate: e.event_date, today: todayIso() })
    if (!check.ok) return void res.status(409).json({ error: check.reason })
    db.transaction(() => {
      db.prepare("UPDATE events SET status = 'en_cours', updated_at = ? WHERE id = ?").run(nowIso(), e.id)
      audit(db, 'events', e.id, e.id, 'status', 'commande', 'en_cours', req.user!.id)
    })()
    res.json({ ok: true, status: 'en_cours' })
  })

  // Clôturer l'événement (En cours → Clôturé) : la facture est générée dans la même transaction (6.3) et apparaît dans « À facturer ».
  r.post('/:id/close', (req, res) => {
    const e = readable(req, res)
    if (!e) return
    const check = checkClose({ role: req.user!.role, assignedAsMaitreHotel: isAssignedMaitre(req.user!.id, e.id), status: e.status as EventStatus })
    if (!check.ok) return void res.status(409).json({ error: check.reason })
    db.transaction(() => {
      db.prepare("UPDATE events SET status = 'cloture', updated_at = ? WHERE id = ?").run(nowIso(), e.id)
      audit(db, 'events', e.id, e.id, 'status', 'en_cours', 'cloture', req.user!.id)
      const inv = issueInvoice(db, e, req.user!.id)
      notify(db, usersWithRole(db, 'facturation'), e.id, 'cloture', `À facturer : ${e.reference}`, [`${titleOf(db, e)} est clôturé : la facture ${inv?.number ?? ''} est prête à être transmise.`])
    })()
    res.json({ ok: true, status: 'cloture' })
  })

  return r
}
