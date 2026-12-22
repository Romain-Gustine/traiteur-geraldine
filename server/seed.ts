// Données de démonstration : EXCLUSIVEMENT fictives. Exécuté automatiquement à la création de la base.
// Histoire de démo : deux semaines à venir, un week-end chargé (7 événements), tous les statuts représentés.

import bcrypt from 'bcryptjs'
import { addDays, isWeekend, weekdayIndex } from '../src/domain/dates.ts'
import { suggestNeeds } from '../src/domain/feasibility.ts'
import { DEFAULT_VAT_RATES } from '../src/domain/invoice.ts'
import { formatClock, todayIso } from '../src/domain/format.ts'
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../src/features/auth/demoData.ts'
import type { Db } from './db.ts'
import { newId, nowIso } from './db.ts'
import { issueInvoice } from './invoicing.ts'
import { notify } from './notify.ts'
import { insertEvent } from './repo.ts'
import { seedPurchasing } from './seedPurchasing.ts'
import { CLIENTS, CLIENT_SOURCES_SEED, CRITICAL_ITEMS, PRODUCTS, VEHICLES, extraPeople } from './seedData.ts'

type Seed = {
  key: string
  client: number | null
  offset: number | null
  start?: string
  end?: string
  location: string | null
  guests: number | null
  type: string | null
  status: string
  notes?: string
  contact?: string // contact sur place (US1)
  // [produit, quantité (null = nombre de personnes), prix unitaire si différent du prix de vente, dérogation de démo (US4B)]
  lines?: [string, number | null, number?, ('demandee' | 'accordee')?][]
  // US4A : articles critiques nécessaires [nom, quantité]
  items?: [string, number][]
  // US4A : forçage de la faisabilité par le CEO (justification)
  forced?: string
}

// Calcule les dossiers selon la date du jour : `sat` = nombre de jours jusqu'au prochain samedi.
function buildEvents(sat: number): Seed[] {
  const sun = sat + 1
  // Les dossiers « hors week-end chargé » évitent le samedi et le dimanche, pour que la démo reste cohérente.
  const wk = (offset: number, today: string): number => {
    const d = addDays(today, offset)
    return isWeekend(d) ? offset + (weekdayIndex(d) === 5 ? 2 : 1) : offset
  }
  const today = todayIso()
  const W = (n: number) => wk(n, today)
  return [
    { key: 'demande_sans_date', client: 0, offset: null, location: null, guests: 60, type: null, status: 'demande', notes: 'Appel reçu ce matin, date à confirmer.' },
    { key: 'demande_liege', client: 4, offset: 12, location: 'Rue des Tilleuls 8, 4000 Liège', guests: 25, type: 'reception_sur_mesure', status: 'demande' },
    { key: 'devis_louise', client: 2, offset: 5, start: '18:30', end: '23:00', location: 'Avenue Louise 120, 1050 Bruxelles', guests: 45, type: 'evenement_entreprise', status: 'devis', lines: [['Buffet froid prestige', null], ['Boissons softs et eaux', null]] },
    // US4B, démo : une ligne sous le minimum sans dérogation (22,50 € minimum), une ligne sous le minimum avec dérogation du CEO.
    { key: 'devis_namur', client: 7, offset: 9, start: '12:00', end: '16:00', location: 'Zoning industriel, 5000 Namur', guests: 120, type: 'buffet_chaud', status: 'devis', lines: [['Buffet chaud du terroir', null, 21.0], ['Assortiment de mignardises', null, 3.2, 'accordee'], ['Livraison dans un rayon de 30 km', 1]] },
    // US4B, démo : horaires non renseignés (bloque la validation) et dérogation demandée par le commercial, en attente du CEO.
    { key: 'devis_commerce', client: 3, offset: 6, location: 'Rue du Commerce 31, 1000 Bruxelles', guests: 30, type: 'reception_sur_mesure', status: 'devis', lines: [['Saumon fumé et blinis', null, 6.5, 'demandee'], ['Boissons softs et eaux', null]] },
    { key: 'devis_colin', client: 5, offset: 8, start: '12:30', end: '16:00', location: 'Rue du Moulin 3, 5100 Jambes', guests: 55, type: 'buffet_froid', status: 'devis', lines: [['Buffet froid classique', null], ['Boissons softs et eaux', null]] },

    // ----- Commandés proches (indicateurs orange / rouge selon le nombre de jours restants) -----
    { key: 'cmd_dejeuner', client: 11, offset: W(1), start: '12:00', end: '15:00', location: 'Rue Neuve 40, 1000 Bruxelles', guests: 50, type: 'evenement_entreprise', status: 'commande', notes: 'Déjeuner de direction, accès par le parking souterrain.', lines: [['Buffet froid classique', null], ['Boissons softs et eaux', null]], items: [['Chaises', 50]] },
    { key: 'cmd_cocktail', client: 13, offset: W(2), start: '18:00', end: '22:00', location: 'Chaussée de Waterloo 800, 1180 Uccle', guests: 35, type: 'reception_sur_mesure', status: 'commande', lines: [['Assortiment de verrines froides', null], ['Saumon fumé et blinis', null], ['Boissons softs et eaux', null]], items: [['Saumon fumé', 3]] },
    { key: 'cmd_melin', client: 1, offset: W(3), start: '19:00', end: '01:00', location: 'Château de Mélin, 1370 Jodoigne', guests: 150, type: 'mariage', status: 'commande', notes: 'Entrée des fournisseurs par la cour arrière. Un invité végétarien à la table 4.', lines: [['Filet de bar, beurre blanc', null], ['Plateau de fromages belges', null], ['Pièce montée (choux)', null], ['Forfait service et mise en place', 24]], items: [['Chaises', 150], ['Verres à vin', 300], ['Champagne', 20], ['Filet de bar', 22], ['Chafing dishes', 18]] },
    { key: 'cmd_liege', client: 8, offset: W(7), start: '11:30', end: '15:00', location: 'Place Saint-Lambert 2, 4000 Liège', guests: 80, type: 'buffet_froid', status: 'commande', lines: [['Buffet froid classique', null], ['Boissons softs et eaux', null]], items: [['Chaises', 80], ['Nappes blanches', 10]] },
    { key: 'cmd_semaine2_a', client: 14, offset: W(10), start: '12:00', end: '16:00', location: 'Rue de la Station 22, 1400 Nivelles', guests: 70, type: 'buffet_chaud', status: 'commande', lines: [['Buffet chaud du terroir', null], ['Gratin dauphinois', null], ['Tarte aux fruits de saison', null]], items: [['Chafing dishes', 8]] },
    { key: 'cmd_semaine2_b', client: 6, offset: W(14), start: '15:00', end: '23:30', location: 'Ferme du Bois, 1300 Wavre', guests: 100, type: 'mariage', status: 'commande', lines: [['Suprême de volaille, sauce aux champignons', null], ['Légumes de saison rôtis', null], ['Assortiment de mignardises', null], ['Forfait service et mise en place', 8]], items: [['Chaises', 100], ['Verres à vin', 200], ['Champagne', 14]] },

    // ----- Aujourd'hui : en cours -----
    { key: 'en_cours_fleurus', client: 12, offset: 0, start: '12:00', end: '14:30', location: 'École communale, Rue de l’École 5, 6220 Fleurus', guests: 200, type: 'livraison', status: 'en_cours', notes: 'Livraison en deux tournées, réfectoire au rez-de-chaussée.', lines: [['Carbonade flamande', null], ['Gratin dauphinois', null], ['Livraison dans un rayon de 30 km', 1]], items: [['Chafing dishes', 20]] },
    // V2 : la journée est pleine quel que soit le jour de la présentation (tournée du chauffeur, production de la cuisine).
    { key: 'auj_matin', client: 13, offset: 0, start: '09:00', end: '10:00', location: 'Chaussée de Waterloo 800, 1180 Uccle', guests: 25, type: 'livraison', status: 'commande', contact: 'Accueil du garage — 0470 55 08 08', notes: 'Petit-déjeuner d’équipe : déposer à l’accueil.', lines: [['Assortiment de mignardises', null], ['Boissons softs et eaux', null], ['Livraison dans un rayon de 30 km', 1]], items: [['Nappes blanches', 3]] },
    { key: 'auj_soiree', client: 2, offset: 0, start: '16:30', end: '22:00', location: 'Avenue Louise 120, 1050 Bruxelles', guests: 60, type: 'evenement_entreprise', status: 'commande', contact: 'Mme Lefèvre — 0470 55 09 09', notes: 'Ascenseur de service à gauche de l’entrée.', lines: [['Assortiment de verrines froides', null], ['Suprême de volaille, sauce aux champignons', null], ['Gratin dauphinois', null], ['Tarte aux fruits de saison', null]], items: [['Chaises', 60], ['Nappes blanches', 8], ['Chafing dishes', 6]] },

    // ----- V2 : devis refusé par le client, et dossiers plus anciens déjà facturés et archivés -----
    { key: 'devis_refuse', client: 6, offset: 16, start: '18:00', end: '23:00', location: 'Rue du Lac 4, 1348 Louvain-la-Neuve', guests: 40, type: 'reception_sur_mesure', status: 'refuse', lines: [['Buffet froid prestige', null]] },
    ...([[-9, 0, 80, 'Buffet froid classique'], [-11, 9, 45, 'Buffet chaud du terroir'], [-13, 4, 110, 'Buffet froid prestige'], [-16, 11, 60, 'Buffet chaud du terroir'], [-20, 14, 95, 'Buffet froid classique'], [-24, 8, 70, 'Buffet froid prestige']] as const).map(([offset, client, guests, product], i): Seed => (
      { key: `archive_${i}`, client, offset, start: '12:00', end: '16:00', location: 'Rue des Archives 1, 1000 Bruxelles', guests, type: product === 'Buffet chaud du terroir' ? 'buffet_chaud' : 'buffet_froid', status: 'cloture', lines: [[product, null], ['Boissons softs et eaux', null]] })),

    // ----- Clôturés : un à facturer depuis hier, deux autres plus anciens (un déjà facturé) -----
    { key: 'cloture_jambes', client: 5, offset: -1, start: '19:00', end: '23:30', location: 'Rue du Moulin 14, 5100 Jambes', guests: 60, type: 'buffet_chaud', status: 'cloture', lines: [['Buffet chaud du terroir', null], ['Tarte aux fruits de saison', null]] },
    { key: 'cloture_marchal', client: 10, offset: -6, start: '11:00', end: '17:00', location: 'Rue Saint-Gilles 90, 4000 Liège', guests: 90, type: 'evenement_entreprise', status: 'cloture', lines: [['Buffet froid prestige', null], ['Boissons softs et eaux', null], ['Forfait service et mise en place', 6]] },
    { key: 'cloture_wauters', client: 9, offset: -3, start: '18:00', end: '22:00', location: 'Avenue de Tervueren 12, 1040 Etterbeek', guests: 45, type: 'reception_sur_mesure', status: 'cloture', lines: [['Assortiment de verrines froides', null], ['Saumon fumé et blinis', null], ['Assortiment de mignardises', null]] },

    // ----- Week-end chargé : 7 événements (samedi et dimanche) -----
    { key: 'sat_mariage', client: 3, offset: sat, start: '16:00', end: '01:00', location: 'Domaine des Hauts-Prés, 1380 Lasne', guests: 120, type: 'mariage', status: 'commande', lines: [['Filet de bar, beurre blanc', null], ['Légumes de saison rôtis', null], ['Plateau de fromages belges', null], ['Pièce montée (choux)', null]], items: [['Chafing dishes', 25], ['Chaises', 120], ['Tables rondes', 15], ['Verres à vin', 240], ['Champagne', 12]] },
    { key: 'sat_entreprise', client: 2, offset: sat, start: '12:00', end: '17:00', location: 'Avenue des Arts 40, 1040 Bruxelles', guests: 60, type: 'evenement_entreprise', status: 'commande', lines: [['Buffet froid prestige', null], ['Boissons softs et eaux', null]], items: [['Chaises', 60], ['Nappes blanches', 8]] },
    { key: 'sat_reception', client: 4, offset: sat, start: '17:00', end: '21:00', location: 'Rue des Tilleuls 8, 4000 Liège', guests: 40, type: 'reception_sur_mesure', status: 'commande', lines: [['Assortiment de verrines froides', null], ['Terrine de campagne maison', null], ['Tarte aux fruits de saison', null]] },
    { key: 'sat_chaud', client: 7, offset: sat, start: '18:00', end: '23:00', location: 'Zoning industriel, 5000 Namur', guests: 80, type: 'buffet_chaud', status: 'commande', notes: 'Le CEO a forcé la validation : matériel complété par une location de chafing dishes.', lines: [['Buffet chaud du terroir', null], ['Gratin dauphinois', null]], items: [['Chafing dishes', 20], ['Chaises', 80]], forced: 'Client historique, location de chafing dishes déjà réservée chez un partenaire.' },
    { key: 'sun_mariage', client: 8, offset: sun, start: '14:00', end: '00:00', location: 'Château de Jehay, 4540 Amay', guests: 150, type: 'mariage', status: 'commande', lines: [['Suprême de volaille, sauce aux champignons', null], ['Gratin dauphinois', null], ['Plateau de fromages belges', null], ['Pièce montée (choux)', null], ['Forfait service et mise en place', 10]], items: [['Chafing dishes', 18], ['Chaises', 150], ['Tables rondes', 19], ['Verres à vin', 300], ['Champagne', 20], ['Foie gras', 3]] },
    { key: 'sun_buffet', client: 12, offset: sun, start: '11:30', end: '16:00', location: 'Rue de l’Industrie 7, 6000 Charleroi', guests: 70, type: 'buffet_froid', status: 'commande', lines: [['Buffet froid classique', null], ['Assortiment de mignardises', null]], items: [['Chaises', 70]] },
    { key: 'sun_livraison', client: 0, offset: sun, start: '10:00', end: '13:00', location: 'Brasserie du Parc, Avenue du Parc 2, 1060 Saint-Gilles', guests: 30, type: 'livraison', status: 'commande', lines: [['Assortiment de verrines froides', null], ['Livraison dans un rayon de 30 km', 1]] },
  ]
}

// US7 : équipes affectées dans la démo. w = serveurs, d = chauffeurs, v = véhicules, mh = maître d'hôtel (rang), flexi = flexi-jobs
// en renfort (postes). Jamais de cuisinier (6.1). Volontairement incomplet pour certains dossiers (indicateurs US10).
const CREW: Record<string, { w: number; d: number; v: number; mh?: number; tour?: boolean; flexi?: Partial<Record<'serveur' | 'chauffeur', number>> }> = {
  cmd_dejeuner: { w: 1, d: 0, v: 0, mh: 0 }, // incomplet à J-1 : rouge
  cmd_cocktail: { w: 2, d: 1, v: 0, mh: 1 }, // véhicule manquant à J-2 : orange
  cmd_melin: { w: 5, d: 1, v: 1, mh: 0 }, // un serveur manquant à J-3 : orange
  cmd_liege: { w: 2, d: 0, v: 0, mh: 0 },
  cmd_semaine2_a: { w: 3, d: 1, v: 1, mh: 1 },
  en_cours_fleurus: { w: 0, d: 1, v: 2, mh: 0, tour: true },
  auj_matin: { w: 0, d: 0, v: 1, tour: true },
  auj_soiree: { w: 2, d: 0, v: 1, mh: 1, tour: true, flexi: { serveur: 1 } },
  cloture_jambes: { w: 3, d: 1, v: 1, mh: 0 },
  cloture_marchal: { w: 4, d: 1, v: 1, mh: 1 },
  cloture_wauters: { w: 2, d: 1, v: 1, mh: 2 },
  sat_mariage: { w: 5, d: 1, v: 1, mh: 0 },
  sat_entreprise: { w: 3, d: 1, v: 1, mh: 1 },
  sat_reception: { w: 1, d: 1, v: 1, mh: 2 }, // un serveur manquant
  sat_chaud: { w: 0, d: 1, v: 1 }, // quasi vide
  sun_mariage: { w: 5, d: 1, v: 1, mh: 0, flexi: { serveur: 1 } },
  sun_buffet: { w: 3, d: 1, v: 1, mh: 1 },
  sun_livraison: { w: 0, d: 1, v: 1 },
}

// US1 : contact sur place (fictif) de quelques dossiers.
const CONTACTS: Record<string, string> = {
  cmd_dejeuner: 'Secrétariat de direction — 0470 55 05 05',
  cmd_melin: 'Mme Dupuis (mariée) — 0470 55 01 01',
  cmd_liege: 'Accueil de la Fondation — 0470 55 04 04',
  en_cours_fleurus: 'Mme Pirotte, économe — 0470 11 22 13',
  sat_mariage: 'M. Vandenberghe — 0470 55 02 02',
  sat_entreprise: 'Accueil du cabinet — 0470 55 06 06',
  sun_mariage: 'Mme Fontaine — 0470 55 03 03',
  sun_buffet: 'M. Marchal, gérant — 0470 55 07 07',
}

const cents = (euros: number) => Math.round(euros * 100)

export type SeedContext = {
  db: Db
  now: string
  today: string
  users: Map<string, string> // clé « rôle[+sous-type] » → id (comptes de démonstration)
  staff: Record<'serveur' | 'cuisinier' | 'chauffeur' | 'flexi_job' | 'maitre_hotel', string[]>
  vehicles: string[]
  items: Map<string, string>
  products: Map<string, { id: string; price: number; min: number; category: string; unit: string }>
  events: Map<string, { id: string; date: string | null; guests: number | null; status: string; seed: Seed }>
  clients: string[]
}

export function seed(db: Db, opts: { bcryptRounds?: number } = {}): void {
  const rounds = opts.bcryptRounds ?? 10
  const now = nowIso()
  const today = todayIso()
  db.transaction(() => {
    const ctx: SeedContext = { db, now, today, users: new Map(), staff: { serveur: [], cuisinier: [], chauffeur: [], flexi_job: [], maitre_hotel: [] }, vehicles: [], items: new Map(), products: new Map(), events: new Map(), clients: [] }
    seedPeople(ctx, rounds)
    seedCatalogue(ctx)
    seedEvents(ctx)
    seedAbsences(ctx)
    seedShifts(ctx)
    seedAssignments(ctx)
    seedReports(ctx)
    seedPurchasing(ctx)
    seedBilling(ctx)
    seedOperations(ctx)
  })()
}

function seedPeople(ctx: SeedContext, rounds: number) {
  const { db, now } = ctx
  const hash = bcrypt.hashSync(DEMO_PASSWORD, rounds)
  const insert = db.prepare('INSERT INTO users (id, email, password_hash, first_name, last_name, role, field_subtype, created_at) VALUES (?,?,?,?,?,?,?,?)')
  for (const a of DEMO_ACCOUNTS) {
    const id = newId()
    ctx.users.set(a.role + (a.fieldSubtype ?? ''), id)
    insert.run(id, a.email, hash, a.firstName, a.lastName, a.role, a.fieldSubtype ?? null, now)
    if (a.role === 'maitre_hotel') ctx.staff.maitre_hotel.push(id)
    if (a.fieldSubtype) ctx.staff[a.fieldSubtype].push(id)
  }
  // 6.2 : cette personne en flexi-job est habituée à tenir le poste de maître d'hôtel.
  db.prepare('UPDATE users SET can_lead = 1 WHERE id = ?').run(ctx.users.get('employe_terrainflexi_job')!)
  for (const p of extraPeople()) {
    const id = newId()
    insert.run(id, p.email, hash, p.first, p.last, p.role, p.subtype, now)
    if (p.role === 'maitre_hotel') ctx.staff.maitre_hotel.push(id)
    else ctx.staff[p.subtype as 'serveur'].push(id)
  }
}

function seedCatalogue(ctx: SeedContext) {
  const { db, now } = ctx
  ctx.clients = CLIENTS.map(([last, first, company, phone], i) => {
    const id = newId()
    db.prepare('INSERT INTO clients (id, last_name, first_name, company, phone, email, source, created_at) VALUES (?,?,?,?,?,?,?,?)').run(
      id, last, first, company, phone, `client${String(i + 1).padStart(2, '0')}@clients.example.com`, CLIENT_SOURCES_SEED[i], now,
    )
    return id
  })
  for (const [name, category, unit, sale, min] of PRODUCTS) {
    const id = newId()
    db.prepare('INSERT INTO products (id, name, category, unit, created_at) VALUES (?,?,?,?,?)').run(id, name, category, unit, now)
    db.prepare('INSERT INTO product_prices (product_id, sale_price_cents, min_price_cents) VALUES (?,?,?)').run(id, cents(sale), cents(min))
    ctx.products.set(name, { id, price: sale, min, category, unit })
  }
  for (const [name, plate, kind] of VEHICLES) {
    const id = newId()
    db.prepare('INSERT INTO vehicles (id, name, plate, kind) VALUES (?,?,?,?)').run(id, name, plate, kind)
    ctx.vehicles.push(id)
  }
  for (const [name, kind, unit, stock] of CRITICAL_ITEMS) {
    const id = newId()
    db.prepare('INSERT INTO critical_items (id, name, kind, unit, stock_quantity) VALUES (?,?,?,?,?)').run(id, name, kind, unit, stock)
    ctx.items.set(name, id)
  }
}

function seedEvents(ctx: SeedContext) {
  const { db, now, today } = ctx
  const commercialId = ctx.users.get('commercial')!
  const adminId = ctx.users.get('admin_ceo')!
  const sat = (() => {
    let n = 1
    while (weekdayIndex(addDays(today, n)) !== 5) n++
    return n
  })()
  for (const s of buildEvents(sat)) {
    const { id } = insertEvent(
      db,
      {
        client_id: s.client === null ? null : ctx.clients[s.client],
        event_date: s.offset === null ? null : addDays(today, s.offset),
        start_time: s.start ?? null,
        end_time: s.end ?? null,
        location: s.location,
        guest_count: s.guests,
        service_type: s.type,
        notes: s.notes ?? null,
        onsite_contact: s.contact ?? CONTACTS[s.key] ?? null,
      },
      s.status,
      commercialId,
    )
    ctx.events.set(s.key, { id, date: s.offset === null ? null : addDays(today, s.offset), guests: s.guests, status: s.status, seed: s })
    for (const [i, [name, qty, price, override]] of (s.lines ?? []).entries()) {
      const p = ctx.products.get(name)!
      const lineId = newId()
      const unitCents = cents(price ?? p.price)
      db.prepare('INSERT INTO quote_lines (id, event_id, product_id, label, quantity, position, created_at) VALUES (?,?,?,?,?,?,?)').run(lineId, id, p.id, name, qty ?? s.guests, i, now)
      db.prepare('INSERT INTO quote_line_prices (quote_line_id, unit_price_cents, min_price_cents) VALUES (?,?,?)').run(lineId, unitCents, cents(p.min))
      if (override === 'accordee') {
        db.prepare(
          "INSERT INTO price_overrides (id, event_id, quote_line_id, status, price_cents, min_price_cents, requested_by, requested_at, approved_by, approved_at, reason) VALUES (?,?,?,'accordee',?,?,?,?,?,?,?)",
        ).run(newId(), id, lineId, unitCents, cents(p.min), commercialId, now, adminId, now, 'Client fidèle depuis 10 ans, volume important : marge réduite acceptée.')
      } else if (override === 'demandee') {
        db.prepare("INSERT INTO price_overrides (id, event_id, quote_line_id, status, price_cents, min_price_cents, kind, request_reason, requested_by, requested_at) VALUES (?,?,?,'demandee',?,?,'client_particulier','Première réception chez nous : le client promet quatre événements l’an prochain.',?,?)").run(newId(), id, lineId, unitCents, cents(p.min), commercialId, now)
      }
    }
    // US4A : besoins proposés par la règle pour tous les dossiers qui ont un devis ou plus.
    if (s.status !== 'demande' && s.guests) {
      const n = suggestNeeds(s.guests, s.type)
      db.prepare('INSERT INTO event_needs (event_id, serveur, chauffeur, vehicule, customized, updated_by, updated_at) VALUES (?,?,?,?,0,?,?)').run(id, n.serveur, n.chauffeur, n.vehicule, commercialId, now)
    }
    for (const [name, qty] of s.items ?? []) db.prepare('INSERT INTO event_item_needs (event_id, item_id, quantity) VALUES (?,?,?)').run(id, ctx.items.get(name)!, qty)
    if (s.forced) {
      db.prepare('INSERT INTO feasibility_overrides (id, event_id, approved_by, justification, shortages, at) VALUES (?,?,?,?,?,?)').run(
        newId(), id, adminId, s.forced, JSON.stringify(['Stock insuffisant pour « Chafing dishes » : 40 en stock, 45 requis']), now,
      )
    }
  }
}

// US3 : absences validées fictives (et disponibilités des flexi-jobs), pour que la faisabilité soit démontrable.
function seedAbsences(ctx: SeedContext) {
  const { db, now, today } = ctx
  const rh = ctx.users.get('rh_logistique')!
  const insert = (userId: string, from: number, to: number, type: string, status: string, comment: string | null, by: string | null = userId) =>
    db.prepare('INSERT INTO absences (id, user_id, start_date, end_date, type, status, comment, requested_by, created_at, decided_by, decided_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      newId(), userId, addDays(today, from), addDays(today, to), type, status, comment, by, now, status === 'demandee' ? null : rh, status === 'demandee' ? null : now,
    )
  const sat = (() => { let n = 1; while (weekdayIndex(addDays(today, n)) !== 5) n++; return n })()
  // Absences validées : congé d'un serveur autour de J+1/J+2, indisponibilité d'un cuisinier le samedi chargé.
  insert(ctx.staff.serveur[2], 1, 2, 'conge', 'validee', 'Congé posé de longue date.')
  insert(ctx.staff.cuisinier[2], sat, sat, 'indisponibilite', 'validee', 'Rendez-vous médical.')
  insert(ctx.staff.chauffeur[3], 15, 17, 'conge', 'validee', null)
  // Flexi-jobs : disponibilités déclarées et validées sur les trois prochaines semaines (sauf un flexi le samedi chargé).
  const flexis = ctx.staff.flexi_job
  flexis.forEach((id, i) => {
    if (i === 3) {
      insert(id, 0, sat - 1, 'disponibilite', 'validee', 'Disponible en semaine uniquement.')
      insert(id, sat + 2, 21, 'disponibilite', 'validee', null)
    } else insert(id, 0, 21, 'disponibilite', 'validee', 'Disponible tous les jours.')
  })
  // Une demande en attente (visible par les RH) et une absence refusée, pour la démo de US3.
  insert(ctx.staff.serveur[4], 9, 11, 'conge', 'demandee', 'Voyage en famille.')
  insert(ctx.users.get('employe_terrainchauffeur')!, 12, 12, 'indisponibilite', 'demandee', 'Contrôle technique du véhicule personnel.')
}

// 6.2 : heures encodées par les RH pour la cuisine centrale : les cuisiniers fixes (roulement le week-end) et un renfort flexi-job.
function seedShifts(ctx: SeedContext) {
  const { db, now, today } = ctx
  const rh = ctx.users.get('rh_logistique')!
  const free = db.prepare("SELECT 1 FROM absences WHERE user_id = ? AND status = 'validee' AND type <> 'disponibilite' AND start_date <= ? AND end_date >= ?")
  const add = db.prepare("INSERT INTO work_shifts (id, user_id, day, start_time, end_time, place, created_by, created_at) VALUES (?,?,?,?,?,'cuisine',?,?)")
  for (let n = -7; n <= 21; n++) {
    const day = addDays(today, n)
    const w = weekdayIndex(day)
    ctx.staff.cuisinier.forEach((id, i) => {
      if ((w === 5 && i >= 6) || (w === 6 && i >= 1 && i <= 2) || free.get(id, day, day)) return
      add.run(newId(), id, day, i % 2 ? '08:00' : '06:00', i % 2 ? '16:00' : '14:00', rh, now)
    })
  }
  add.run(newId(), ctx.users.get('employe_terrainflexi_job')!, addDays(today, 1), '08:00', '14:00', rh, now)
}

// US7 : affectations de démonstration. Une personne n'est affectée qu'à un seul événement par jour, jamais pendant une absence validée.
function seedAssignments(ctx: SeedContext) {
  const { db, now } = ctx
  const adminId = ctx.users.get('rh_logistique')!
  const used = new Map<string, Set<string>>() // date → personnes déjà prises (y compris planifiées en cuisine)
  for (const x of db.prepare('SELECT day, user_id FROM work_shifts').all() as { day: string; user_id: string }[]) used.set(x.day, (used.get(x.day) ?? new Set<string>()).add(x.user_id))
  const absent = (userId: string, date: string) =>
    Boolean(db.prepare("SELECT 1 FROM absences WHERE user_id = ? AND status = 'validee' AND type <> 'disponibilite' AND start_date <= ? AND end_date >= ?").get(userId, date, date))
  const take = (pool: string[], date: string, n: number): string[] => {
    const taken = used.get(date) ?? new Set<string>()
    used.set(date, taken)
    const out: string[] = []
    for (const id of pool) {
      if (out.length === n) break
      if (!taken.has(id) && !absent(id, date)) { taken.add(id); out.push(id) }
    }
    return out
  }
  const add = (eventId: string, userId: string | null, vehicleId: string | null, role: string | null) =>
    db.prepare('INSERT INTO assignments (id, event_id, user_id, vehicle_id, role_on_event, created_by, created_at) VALUES (?,?,?,?,?,?,?)').run(newId(), eventId, userId, vehicleId, role, adminId, now)
  const vehicleUse = new Map<string, number>()
  for (const [key, c] of Object.entries(CREW)) {
    const ev = ctx.events.get(key)!
    const date = ev.date!
    // Tournée : le même chauffeur enchaîne les livraisons du jour (créneaux qui ne se chevauchent pas).
    if (c.tour) {
      add(ev.id, ctx.staff.chauffeur[0], null, 'chauffeur')
      used.set(date, (used.get(date) ?? new Set<string>()).add(ctx.staff.chauffeur[0]))
    }
    for (const id of take(ctx.staff.serveur, date, c.w)) add(ev.id, id, null, 'serveur')
    for (const id of take(ctx.staff.chauffeur, date, c.d)) add(ev.id, id, null, 'chauffeur')
    for (const [role, n] of Object.entries(c.flexi ?? {})) for (const id of take(ctx.staff.flexi_job, date, n)) add(ev.id, id, null, role)
    if (c.mh !== undefined) for (const id of take(ctx.staff.maitre_hotel.slice(c.mh), date, 1)) add(ev.id, id, null, 'maitre_hotel')
    const first = vehicleUse.get(date) ?? 0
    for (let i = 0; i < c.v; i++) add(ev.id, null, ctx.vehicles[(first + i) % ctx.vehicles.length], null)
    vehicleUse.set(date, first + c.v)
  }
}

// US8 et 6.3 : TVA par catégorie (valeurs par défaut à confirmer). Chaque dossier clôturé a sa facture, générée à la clôture ;
// deux d'entre elles ne sont pas encore transmises au client (« Dossiers à facturer »).
function seedBilling(ctx: SeedContext) {
  const { db, now } = ctx
  for (const [category, rate] of Object.entries(DEFAULT_VAT_RATES)) db.prepare('INSERT INTO vat_rates (category, rate_percent) VALUES (?,?)').run(category, rate)
  const closed = [...ctx.events].filter(([, e]) => e.status === 'cloture').sort(([, a], [, b]) => a.date!.localeCompare(b.date!))
  for (const [key, ev] of closed) {
    const row = db.prepare('SELECT id, reference, client_id FROM events WHERE id = ?').get(ev.id) as { id: string; reference: string; client_id: string | null }
    const inv = issueInvoice(db, row, ctx.users.get('admin_ceo')!, ev.date!)!
    if (key === 'cloture_jambes' || key === 'cloture_marchal') continue
    db.prepare('UPDATE invoices SET sent_at = ? WHERE id = ?').run(now, inv.id)
    if (key.startsWith('archive_')) db.prepare('UPDATE events SET archived_at = ? WHERE id = ?').run(now, ev.id)
  }
}

// US2 : rapports de démonstration. Les événements clôturés ont un rapport envoyé par leur maître d'hôtel affecté ;
// l'événement en cours a un brouillon.
function seedReports(ctx: SeedContext) {
  const { db, now } = ctx
  const author = (eventId: string) => (db.prepare("SELECT user_id FROM assignments WHERE event_id = ? AND role_on_event = 'maitre_hotel'").get(eventId) as { user_id: string }).user_id
  const add = (key: string, status: 'brouillon' | 'envoye', f: { course: string; remarks?: string; gaps?: string }) => {
    const ev = ctx.events.get(key)!
    db.prepare("INSERT INTO event_reports (id, event_id, author_id, course, client_remarks, gaps, status, created_at, updated_at, sent_at) VALUES (?,?,?,?,?,?,?,?,?,?)").run(
      newId(), ev.id, author(ev.id), f.course, f.remarks ?? null, f.gaps ?? null, status, now, now, status === 'envoye' ? now : null,
    )
  }
  add('cloture_jambes', 'envoye', { course: 'Installation terminée à 17 h 30. Service du buffet chaud à 19 h 15, dessert à 21 h 45. Tout s’est déroulé sans accroc.', remarks: 'Le client a félicité l’équipe pour la présentation du buffet.', gaps: '58 convives présents au lieu de 60.' })
  add('cloture_marchal', 'envoye', { course: 'Accueil à 11 h, buffet servi à 12 h 30. Départ du dernier invité vers 16 h 30.', remarks: 'Demande d’un buffet végétarien plus fourni pour la prochaine fois.', gaps: 'Fin à 17 h 30 au lieu de 17 h : une demi-heure de service en plus.' })
  add('cloture_wauters', 'envoye', { course: 'Cocktail dînatoire sans difficulté, ambiance très agréable.', gaps: 'Aucun écart.' })
  add('en_cours_fleurus', 'brouillon', { course: 'Première tournée livrée à 12 h 05, seconde à 12 h 40.' })
  // 6.5 : les RH et la logistique ne verront que la livraison et le matériel, pas la remarque du client.
  const incident = (key: string, kind: string, body: string) => db.prepare('INSERT INTO event_incidents (id, event_id, kind, body, author_id, created_at) VALUES (?,?,?,?,?,?)').run(newId(), ctx.events.get(key)!.id, kind, body, author(ctx.events.get(key)!.id), now)
  incident('cloture_marchal', 'livraison', 'Livraison des boissons arrivée avec 20 minutes de retard.')
  incident('cloture_marchal', 'materiel', 'Un chafing dish défectueux, remplacé en 10 minutes.')
  incident('cloture_marchal', 'client', 'Le client a trouvé le buffet végétarien trop réduit.')
}

// V2 : relances, prix, contrôles au départ et demandes, pour que chaque rôle ait quelque chose à faire dès l'ouverture, quel que soit
// le jour de la présentation.
function seedOperations(ctx: SeedContext) {
  const { db, now, today } = ctx
  const user = (k: string) => ctx.users.get(k)!
  const ev = (k: string) => ctx.events.get(k)!.id
  const ref = (k: string) => (db.prepare('SELECT reference FROM events WHERE id = ?').get(ev(k)) as { reference: string }).reference
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()

  // Tunnel de vente : deux relances dues (une prospection, un devis), d'autres à venir.
  const track = db.prepare('INSERT INTO quote_tracking (event_id, status, sent_at, reason, updated_by, updated_at) VALUES (?,?,?,?,?,?)')
  const follow = (k: string, days: number) => db.prepare('UPDATE events SET follow_up_on = ? WHERE id = ?').run(addDays(today, days), ev(k))
  track.run(ev('devis_louise'), 'envoye', addDays(today, -3), null, user('commercial'), now); follow('devis_louise', 2)
  track.run(ev('devis_colin'), 'envoye', addDays(today, -8), null, user('commercial'), now); follow('devis_colin', -1)
  follow('demande_liege', 0); follow('demande_sans_date', 3)
  db.prepare('INSERT INTO follow_ups (id, event_id, note, next_on, by_id, at) VALUES (?,?,?,?,?,?)').run(newId(), ev('devis_colin'), 'Le client compare avec un autre traiteur, réponse en fin de semaine.', addDays(today, -1), user('commercial'), ago(4))
  track.run(ev('devis_refuse'), 'refuse', addDays(today, -6), 'Budget trop élevé, le client choisit une formule plus simple.', user('commercial'), now)
  for (const [key, e] of ctx.events) if (['commande', 'en_cours', 'cloture'].includes(e.status)) track.run(ev(key), 'accepte', addDays(today, -30), null, user('commercial'), now)

  // Historique des prix du catalogue : qui, quand, ancien et nouveau prix.
  const price = db.prepare("INSERT INTO audit_log (table_name, record_id, event_id, field, old_value, new_value, changed_by, changed_at) VALUES ('product_prices',?,NULL,?,?,?,?,?)")
  price.run(ctx.products.get('Filet de bar, beurre blanc')!.id, 'sale_price', '18', '19', user('admin_ceo'), ago(21))
  price.run(ctx.products.get('Filet de bar, beurre blanc')!.id, 'min_price', '14.8', '15.5', user('admin_ceo'), ago(21))
  price.run(ctx.products.get('Saumon fumé et blinis')!.id, 'sale_price', '8.5', '8.9', user('responsable_cuisine'), ago(9))

  // Contrôles au départ : le matin est parti complet ; la livraison de midi est partie avec une liste incomplète ; la soirée est à faire.
  const check = (k: string, list: 'materiel' | 'cuisine', max = Infinity) => {
    const rows = (list === 'materiel'
      ? db.prepare("SELECT n.item_id AS key, n.quantity FROM event_item_needs n JOIN critical_items i ON i.id = n.item_id WHERE n.event_id = ? AND i.kind = 'materiel' ORDER BY i.name").all(ev(k))
      : db.prepare("SELECT l.id AS key, l.quantity FROM quote_lines l JOIN products p ON p.id = l.product_id WHERE l.event_id = ? AND p.category NOT IN ('Service','Livraison') ORDER BY l.position").all(ev(k))) as { key: string; quantity: number }[]
    for (const r of rows.slice(0, max)) db.prepare('INSERT INTO checklist_marks (event_id, list, item_key, quantity, checked_by, checked_at) VALUES (?,?,?,?,?,?)').run(ev(k), list, r.key, r.quantity, user(list === 'materiel' ? 'rh_logistique' : 'responsable_cuisine'), now)
  }
  // Heure de départ plausible : celle prévue ce matin, ou maintenant si la démo commence plus tôt.
  const clock = (hhmm: string) => {
    const minutes = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5))
    return new Date(Date.now() - Math.max(0, minutes(formatClock(now)) - minutes(hhmm)) * 60_000).toISOString()
  }
  const depart = (k: string, at: string, note: string | null) => db.prepare('UPDATE events SET departed_at = ?, departed_by = ?, departure_note = ? WHERE id = ?').run(clock(at), user('employe_terrainchauffeur'), note, ev(k))
  check('auj_matin', 'materiel'); check('auj_matin', 'cuisine'); depart('auj_matin', '07:28', null)
  check('en_cours_fleurus', 'materiel'); check('en_cours_fleurus', 'cuisine', 1); depart('en_cours_fleurus', '10:34', 'Liste incomplète : cuisine 1 sur 2')
  check('auj_soiree', 'materiel', 1); check('auj_soiree', 'cuisine', 1)
  notify(db, [user('admin_ceo'), user('responsable_evenementiel')], ev('en_cours_fleurus'), 'depart_incomplet', `Départ avec une liste incomplète : ${ref('en_cours_fleurus')}`, ['Liste incomplète : cuisine 1 sur 2.'])

  // Une modification appliquée hier, et une demande après la limite de 24 h, qui attend l'accord du CEO.
  const dishes = ['Suprême de volaille, sauce aux champignons : quantité 50 → 60', 'Gratin dauphinois : quantité 50 → 60']
  const soiree = `Modification de ${ref('auj_soiree')} (Événement d’entreprise · Cabinet Lefèvre & Associés)`
  notify(db, [user('responsable_cuisine')], ev('auj_soiree'), 'modification', soiree, dishes)
  notify(db, [user('rh_logistique')], ev('auj_soiree'), 'modification', soiree, ['Chaises : 50 → 60'])
  notify(db, [user('responsable_evenementiel')], ev('auj_soiree'), 'modification', soiree, [...dishes, 'Chaises : 50 → 60'])
  const lines = ['Nombre de personnes : 60 → 66']
  db.prepare('INSERT INTO change_requests (id, event_id, requested_by, requested_at, payload, summary) VALUES (?,?,?,?,?,?)').run(newId(), ev('auj_soiree'), user('commercial'), now, JSON.stringify({ fields: { guestCount: 66 } }), JSON.stringify(lines))
  notify(db, [user('admin_ceo')], ev('auj_soiree'), 'demande_modification', `Demande de modification à valider : ${ref('auj_soiree')}`, lines)
  notify(db, [user('admin_ceo')], ev('devis_commerce'), 'demande_derogation', `Dérogation de prix demandée : ${ref('devis_commerce')}`, ['Saumon fumé et blinis (client particulier).'])
  notify(db, [user('facturation')], ev('cloture_jambes'), 'cloture', `À facturer : ${ref('cloture_jambes')}`, ['La facture a été générée à la clôture : elle est prête à être transmise.'])
}
