// Seed de démonstration : données EXCLUSIVEMENT fictives. Relançable sans créer de doublons.
// Utilise la clé service_role : ce script ne tourne que côté Node, jamais dans le navigateur.
//   npm run seed

import { config } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../src/features/auth/demoData.ts'
import { todayIso } from '../src/domain/format.ts'

config({ path: '.env.local' })

const url = process.env.SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !serviceKey) {
  console.error('SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY doivent être renseignées dans .env.local (voir README).')
  process.exit(1)
}
const db = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } })

const fail = (what: string, error: { message: string } | null) => {
  if (error) {
    console.error(`Échec : ${what} — ${error.message}`)
    process.exit(1)
  }
}

// ---------- Comptes ----------
async function seedUsers(): Promise<Map<string, string>> {
  const ids = new Map<string, string>() // email -> id
  const { data: existing, error } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 })
  fail('lecture des comptes', error)
  for (const u of existing!.users) if (u.email) ids.set(u.email.toLowerCase(), u.id)

  for (const a of DEMO_ACCOUNTS) {
    let id = ids.get(a.email)
    if (!id) {
      const { data, error: e } = await db.auth.admin.createUser({ email: a.email, password: DEMO_PASSWORD, email_confirm: true })
      fail(`création du compte ${a.email}`, e)
      id = data.user!.id
      ids.set(a.email, id)
    }
    const { error: pe } = await db.from('profiles').upsert({
      id,
      first_name: a.firstName,
      last_name: a.lastName,
      role: a.role,
      field_subtype: a.fieldSubtype ?? null,
    })
    fail(`profil ${a.email}`, pe)
  }
  console.log(`✔ ${DEMO_ACCOUNTS.length} comptes de démonstration`)
  return ids
}

// ---------- Clients ----------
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

const clientEmail = (i: number) => `client${String(i + 1).padStart(2, '0')}@clients.example.com`

async function seedClients(): Promise<Map<number, string>> {
  const { data: existing, error } = await db.from('clients').select('id, email')
  fail('lecture des clients', error)
  const byEmail = new Map(existing!.map((c) => [c.email?.toLowerCase(), c.id]))
  const ids = new Map<number, string>()
  for (const [i, [last, first, company, phone]] of CLIENTS.entries()) {
    const email = clientEmail(i)
    let id = byEmail.get(email)
    if (!id) {
      const { data, error: e } = await db.from('clients').insert({ last_name: last, first_name: first, company, phone, email }).select('id').single()
      fail(`client ${email}`, e)
      id = data!.id
    }
    ids.set(i, id!)
  }
  console.log(`✔ ${CLIENTS.length} clients fictifs`)
  return ids
}

// ---------- Produits ----------
// [nom, catégorie, unité, prix de vente, prix minimum]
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

async function seedProducts(): Promise<Map<string, { id: string; price: number }>> {
  const { error } = await db.from('products').upsert(PRODUCTS.map(([name, category, unit]) => ({ name, category, unit })), { onConflict: 'name' })
  fail('produits', error)
  const { data, error: e2 } = await db.from('products').select('id, name')
  fail('lecture des produits', e2)
  const byName = new Map(data!.map((p) => [p.name, p.id]))
  const prices = PRODUCTS.map(([name, , , sale, min]) => ({ product_id: byName.get(name)!, sale_price: sale, min_price: min }))
  const { error: e3 } = await db.from('product_prices').upsert(prices, { onConflict: 'product_id' })
  fail('prix des produits', e3)
  console.log(`✔ ${PRODUCTS.length} produits fictifs avec prix et prix minimum`)
  return new Map(PRODUCTS.map(([name, , , sale]) => [name, { id: byName.get(name)!, price: sale }]))
}

// ---------- Dossiers ----------
const addDays = (iso: string, n: number): string => {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

type Seed = {
  client: number | null
  offset: number | null
  start?: string
  end?: string
  location: string | null
  guests: number | null
  type: string | null
  status: 'demande' | 'devis' | 'commande' | 'en_cours' | 'cloture'
  notes?: string
  lines?: [string, number][] // [produit, quantité]
}

const EVENTS: Seed[] = [
  { client: 0, offset: null, location: null, guests: 60, type: null, status: 'demande', notes: 'Appel reçu ce matin, date à confirmer.' },
  { client: 4, offset: 12, location: 'Rue des Tilleuls 8, 4000 Liège', guests: 25, type: 'reception_sur_mesure', status: 'demande' },
  { client: 2, offset: 5, start: '18:30', end: '23:00', location: 'Avenue Louise 120, 1050 Bruxelles', guests: 45, type: 'evenement_entreprise', status: 'devis', lines: [['Buffet froid prestige', 45], ['Boissons softs et eaux', 45]] },
  { client: 7, offset: 9, start: '12:00', end: '16:00', location: 'Zoning industriel, 5000 Namur', guests: 120, type: 'buffet_chaud', status: 'devis', lines: [['Buffet chaud du terroir', 120], ['Assortiment de mignardises', 120], ['Livraison dans un rayon de 30 km', 1]] },
  { client: 1, offset: 3, start: '19:00', end: '01:00', location: 'Château de Mélin, 1370 Jodoigne', guests: 150, type: 'mariage', status: 'commande', lines: [['Filet de bar, beurre blanc', 150], ['Plateau de fromages belges', 150], ['Pièce montée (choux)', 150], ['Forfait service et mise en place', 24]] },
  { client: 8, offset: 7, start: '11:30', end: '15:00', location: 'Place Saint-Lambert 2, 4000 Liège', guests: 80, type: 'buffet_froid', status: 'commande', lines: [['Buffet froid classique', 80], ['Boissons softs et eaux', 80]] },
  { client: 12, offset: 0, start: '12:00', end: '14:30', location: 'École communale, Rue de l’École 5, 6220 Fleurus', guests: 200, type: 'livraison', status: 'en_cours', lines: [['Carbonade flamande', 200], ['Gratin dauphinois', 200], ['Livraison dans un rayon de 30 km', 1]] },
  { client: 5, offset: -1, start: '19:00', end: '23:30', location: 'Rue du Moulin 14, 5100 Jambes', guests: 60, type: 'buffet_chaud', status: 'cloture', lines: [['Buffet chaud du terroir', 60], ['Tarte aux fruits de saison', 60]] },
]

async function seedEvents(clientIds: Map<number, string>, products: Map<string, { id: string; price: number }>, commercialId: string) {
  // Idempotence : si des dossiers liés aux clients de démonstration existent déjà, on ne recrée rien.
  const { count, error } = await db.from('events').select('id', { count: 'exact', head: true }).in('client_id', [...clientIds.values()])
  fail('lecture des dossiers', error)
  if ((count ?? 0) > 0) {
    console.log(`✔ dossiers de démonstration déjà présents (${count}), rien à créer`)
    return
  }
  const today = todayIso()
  for (const s of EVENTS) {
    const { data, error: e } = await db
      .from('events')
      .insert({
        client_id: s.client === null ? null : clientIds.get(s.client),
        event_date: s.offset === null ? null : addDays(today, s.offset),
        start_time: s.start ?? null,
        end_time: s.end ?? null,
        location: s.location,
        guest_count: s.guests,
        service_type: s.type,
        status: s.status,
        notes: s.notes ?? null,
        created_by: commercialId,
      })
      .select('id')
      .single()
    fail('dossier', e)
    for (const [i, [name, qty]] of (s.lines ?? []).entries()) {
      const p = products.get(name)!
      const { data: line, error: le } = await db.from('quote_lines').insert({ event_id: data!.id, product_id: p.id, label: name, quantity: qty, position: i }).select('id').single()
      fail('ligne de devis', le)
      const { error: pe } = await db.from('quote_line_prices').insert({ quote_line_id: line!.id, unit_price: p.price })
      fail('prix de ligne', pe)
    }
  }
  console.log(`✔ ${EVENTS.length} dossiers d’événements fictifs`)
}

async function main() {
  const users = await seedUsers()
  const clients = await seedClients()
  const products = await seedProducts()
  const commercial = DEMO_ACCOUNTS.find((a) => a.role === 'commercial')!
  await seedEvents(clients, products, users.get(commercial.email)!)
  console.log('\nTerminé. Mot de passe de tous les comptes de démonstration :', DEMO_PASSWORD)
}

void main()
