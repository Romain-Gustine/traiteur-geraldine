// Données de démonstration : EXCLUSIVEMENT fictives. Exécuté automatiquement à la création de la base.

import bcrypt from 'bcryptjs'
import { todayIso } from '../src/domain/format.ts'
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../src/features/auth/demoData.ts'
import type { Db } from './db.ts'
import { newId, nowIso } from './db.ts'
import { insertEvent } from './repo.ts'

const CLIENTS = [
  ['Martin', 'Élodie', 'Brasserie du Parc', '0470 11 22 01'],
  ['Dupuis', 'Antoine', null, '0470 11 22 02'],
  ['Lefèvre', 'Camille', 'Cabinet Lefèvre & Associés', '0470 11 22 03'],
  ['Vandenberghe', 'Pieter', 'Immo Vandenberghe', '0470 11 22 04'],
  ['Hoffmann', 'Clara', null, '0470 11 22 05'],
  ['Colin', 'Maxime', 'Colin Menuiserie', '0470 11 22 06'],
  ['Bertrand', 'Isabelle', null, '0470 11 22 07'],
  ['Declercq', 'Jonas', 'Declercq Logistics', '0470 11 22 08'],
  ['Fontaine', 'Sarah', 'Fondation Fontaine', '0470 11 22 09'],
  ['Wauters', 'Gilles', null, '0470 11 22 10'],
  ['Marchal', 'Lucie', 'Studio Marchal', '0470 11 22 11'],
  ['Georges', 'Olivier', null, '0470 11 22 12'],
  ['Pirotte', 'Valérie', 'École communale de Fleurus', '0470 11 22 13'],
  ['De Smet', 'Kevin', 'Smet Automobiles', '0470 11 22 14'],
  ['Laurent', 'Marie', null, '0470 11 22 15'],
] as const

// [nom, catégorie, unité, prix de vente (€), prix minimum (€)]
const PRODUCTS: [string, string, string, number, number][] = [
  ['Assortiment de verrines froides', 'Entrées froides', 'personne', 6.5, 5.2],
  ['Saumon fumé et blinis', 'Entrées froides', 'personne', 8.9, 7.1],
  ['Terrine de campagne maison', 'Entrées froides', 'personne', 5.8, 4.6],
  ['Buffet froid classique', 'Buffets', 'personne', 24.0, 19.5],
  ['Buffet froid prestige', 'Buffets', 'personne', 36.0, 29.0],
  ['Buffet chaud du terroir', 'Buffets', 'personne', 28.0, 22.5],
  ['Suprême de volaille, sauce aux champignons', 'Plats chauds', 'personne', 14.5, 11.8],
  ['Filet de bar, beurre blanc', 'Plats chauds', 'personne', 19.0, 15.5],
  ['Carbonade flamande', 'Plats chauds', 'personne', 13.5, 10.9],
  ['Gratin dauphinois', 'Accompagnements', 'personne', 3.2, 2.5],
  ['Légumes de saison rôtis', 'Accompagnements', 'personne', 3.0, 2.4],
  ['Plateau de fromages belges', 'Fromages', 'personne', 6.0, 4.8],
  ['Assortiment de mignardises', 'Desserts', 'personne', 4.5, 3.6],
  ['Pièce montée (choux)', 'Desserts', 'pièce', 3.8, 3.0],
  ['Tarte aux fruits de saison', 'Desserts', 'personne', 4.2, 3.4],
  ['Boissons softs et eaux', 'Boissons', 'personne', 3.5, 2.8],
  ['Forfait service et mise en place', 'Service', 'heure', 38.0, 32.0],
  ['Livraison dans un rayon de 30 km', 'Livraison', 'forfait', 90.0, 75.0],
]

type Seed = {
  client: number | null
  offset: number | null
  start?: string
  end?: string
  location: string | null
  guests: number | null
  type: string | null
  status: string
  notes?: string
  // [produit, quantité, prix unitaire si différent du prix de vente, dérogation de démo (US4B)]
  lines?: [string, number, number?, ('demandee' | 'accordee')?][]
}

const EVENTS: Seed[] = [
  { client: 0, offset: null, location: null, guests: 60, type: null, status: 'demande', notes: 'Appel reçu ce matin, date à confirmer.' },
  { client: 4, offset: 12, location: 'Rue des Tilleuls 8, 4000 Liège', guests: 25, type: 'reception_sur_mesure', status: 'demande' },
  { client: 2, offset: 5, start: '18:30', end: '23:00', location: 'Avenue Louise 120, 1050 Bruxelles', guests: 45, type: 'evenement_entreprise', status: 'devis', lines: [['Buffet froid prestige', 45], ['Boissons softs et eaux', 45]] },
  // US4B, démo : une ligne sous le minimum sans dérogation (22,50 € minimum), une ligne sous le minimum avec dérogation du CEO.
  { client: 7, offset: 9, start: '12:00', end: '16:00', location: 'Zoning industriel, 5000 Namur', guests: 120, type: 'buffet_chaud', status: 'devis', lines: [['Buffet chaud du terroir', 120, 21.0], ['Assortiment de mignardises', 120, 3.2, 'accordee'], ['Livraison dans un rayon de 30 km', 1]] },
  // US4B, démo : horaires non renseignés (bloque la validation) et dérogation demandée par le commercial, en attente du CEO.
  { client: 3, offset: 6, location: 'Rue du Commerce 31, 1000 Bruxelles', guests: 30, type: 'reception_sur_mesure', status: 'devis', lines: [['Saumon fumé et blinis', 30, 6.5, 'demandee'], ['Boissons softs et eaux', 30]] },
  { client: 1, offset: 3, start: '19:00', end: '01:00', location: 'Château de Mélin, 1370 Jodoigne', guests: 150, type: 'mariage', status: 'commande', lines: [['Filet de bar, beurre blanc', 150], ['Plateau de fromages belges', 150], ['Pièce montée (choux)', 150], ['Forfait service et mise en place', 24]] },
  { client: 8, offset: 7, start: '11:30', end: '15:00', location: 'Place Saint-Lambert 2, 4000 Liège', guests: 80, type: 'buffet_froid', status: 'commande', lines: [['Buffet froid classique', 80], ['Boissons softs et eaux', 80]] },
  { client: 12, offset: 0, start: '12:00', end: '14:30', location: 'École communale, Rue de l’École 5, 6220 Fleurus', guests: 200, type: 'livraison', status: 'en_cours', lines: [['Carbonade flamande', 200], ['Gratin dauphinois', 200], ['Livraison dans un rayon de 30 km', 1]] },
  { client: 5, offset: -1, start: '19:00', end: '23:30', location: 'Rue du Moulin 14, 5100 Jambes', guests: 60, type: 'buffet_chaud', status: 'cloture', lines: [['Buffet chaud du terroir', 60], ['Tarte aux fruits de saison', 60]] },
]

const addDays = (iso: string, n: number): string => {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

const cents = (euros: number) => Math.round(euros * 100)

export function seed(db: Db, opts: { bcryptRounds?: number } = {}): void {
  const rounds = opts.bcryptRounds ?? 10
  const now = nowIso()
  db.transaction(() => {
    const userIds = new Map<string, string>()
    const hash = bcrypt.hashSync(DEMO_PASSWORD, rounds)
    for (const a of DEMO_ACCOUNTS) {
      const id = newId()
      userIds.set(a.role + (a.fieldSubtype ?? ''), id)
      db.prepare('INSERT INTO users (id, email, password_hash, first_name, last_name, role, field_subtype, created_at) VALUES (?,?,?,?,?,?,?,?)').run(
        id, a.email, hash, a.firstName, a.lastName, a.role, a.fieldSubtype ?? null, now,
      )
    }

    const clientIds = CLIENTS.map(([last, first, company, phone], i) => {
      const id = newId()
      db.prepare('INSERT INTO clients (id, last_name, first_name, company, phone, email, created_at) VALUES (?,?,?,?,?,?,?)').run(
        id, last, first, company, phone, `client${String(i + 1).padStart(2, '0')}@clients.example.com`, now,
      )
      return id
    })

    const products = new Map<string, { id: string; price: number; min: number }>()
    for (const [name, category, unit, sale, min] of PRODUCTS) {
      const id = newId()
      db.prepare('INSERT INTO products (id, name, category, unit, created_at) VALUES (?,?,?,?,?)').run(id, name, category, unit, now)
      db.prepare('INSERT INTO product_prices (product_id, sale_price_cents, min_price_cents) VALUES (?,?,?)').run(id, cents(sale), cents(min))
      products.set(name, { id, price: sale, min })
    }

    const commercialId = userIds.get('commercial')!
    const today = todayIso()
    for (const s of EVENTS) {
      const { id } = insertEvent(
        db,
        {
          client_id: s.client === null ? null : clientIds[s.client],
          event_date: s.offset === null ? null : addDays(today, s.offset),
          start_time: s.start ?? null,
          end_time: s.end ?? null,
          location: s.location,
          guest_count: s.guests,
          service_type: s.type,
          notes: s.notes ?? null,
        },
        s.status,
        commercialId,
      )
      for (const [i, [name, qty, price, override]] of (s.lines ?? []).entries()) {
        const p = products.get(name)!
        const lineId = newId()
        const unitCents = cents(price ?? p.price)
        db.prepare('INSERT INTO quote_lines (id, event_id, product_id, label, quantity, position, created_at) VALUES (?,?,?,?,?,?,?)').run(lineId, id, p.id, name, qty, i, now)
        db.prepare('INSERT INTO quote_line_prices (quote_line_id, unit_price_cents) VALUES (?,?)').run(lineId, unitCents)
        if (override === 'accordee') {
          db.prepare(
            "INSERT INTO price_overrides (id, event_id, quote_line_id, status, price_cents, min_price_cents, requested_by, requested_at, approved_by, approved_at, reason) VALUES (?,?,?,'accordee',?,?,?,?,?,?,?)",
          ).run(newId(), id, lineId, unitCents, cents(p.min), commercialId, now, userIds.get('admin_ceo')!, now, 'Client fidèle depuis 10 ans, volume important : marge réduite acceptée.')
        } else if (override === 'demandee') {
          db.prepare("INSERT INTO price_overrides (id, event_id, quote_line_id, status, price_cents, min_price_cents, requested_by, requested_at) VALUES (?,?,?,'demandee',?,?,?,?)").run(newId(), id, lineId, unitCents, cents(p.min), commercialId, now)
        }
      }
    }
  })()
}
