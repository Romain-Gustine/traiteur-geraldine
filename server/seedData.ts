// Données fictives du seed : clients, catalogue, personnel, véhicules, articles critiques.
// EXCLUSIVEMENT fictives. Les dossiers et leur histoire de démo sont dans seed.ts.

export const CLIENTS = [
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

// 6.7 : origine de chaque client, dans le même ordre.
export const CLIENT_SOURCES_SEED = ['client_fidele', 'instagram', 'recommandation', 'client_fidele', 'facebook', 'site_web', 'instagram', 'client_fidele', 'salon', 'facebook', 'site_web', 'recommandation', 'client_fidele', 'site_web', 'instagram'] as const

// [nom, catégorie, unité, prix de vente (€), prix minimum (€)]
export const PRODUCTS: [string, string, string, number, number][] = [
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

// Personnel de terrain fictif supplémentaire (en plus des comptes de démonstration), pour que les contrôles de
// faisabilité et les affectations aient un vrai vivier. Même mot de passe de démonstration que les autres comptes.
const NAMES: [string, string][] = [
  ['Emma', 'Lambrecht'], ['Noah', 'Vandamme'], ['Louise', 'Gérard'], ['Arthur', 'Mertens'], ['Chloé', 'Jacobs'],
  ['Lucas', 'Pauwels'], ['Manon', 'Willems'], ['Gabriel', 'Hendrickx'], ['Jade', 'Goossens'], ['Nathan', 'Michiels'],
  ['Zoé', 'Dumont'], ['Victor', 'Lemaire'], ['Alice', 'Wouters'], ['Maxime', 'Bastin'], ['Camille', 'Thiry'],
  ['Théo', 'Leclercq'], ['Sarah', 'Dupont'], ['Mathis', 'Renaud'], ['Lola', 'Servais'], ['Antoine', 'Collard'],
  ['Eva', 'Hubert'], ['Simon', 'Mathieu'], ['Clara', 'Lejeune'], ['Jules', 'Fontaine'], ['Nina', 'Closset'],
  ['Oscar', 'Delvaux'], ['Inaya', 'Poncelet'], ['Rayan', 'Baudoin'], ['Margaux', 'Stassin'], ['Elias', 'Delcourt'], ['Lina', 'Marchand'],
]

// [sous-type, nombre total souhaité, e-mail du compte de démonstration déjà existant]
export const STAFF_TARGETS = [
  { subtype: 'serveur', total: 12 },
  { subtype: 'cuisinier', total: 8 },
  { subtype: 'chauffeur', total: 4 },
  { subtype: 'flexi_job', total: 4 },
] as const

export const EXTRA_MAITRES_HOTEL = 2 // en plus de Thomas Peeters

export function extraPeople(): { role: 'employe_terrain' | 'maitre_hotel'; subtype: string | null; email: string; first: string; last: string }[] {
  const out: ReturnType<typeof extraPeople> = []
  let n = 0
  const next = () => NAMES[n++ % NAMES.length]
  for (const t of STAFF_TARGETS) {
    for (let i = 2; i <= t.total; i++) {
      const [first, last] = next()
      const slug = t.subtype === 'flexi_job' ? 'flexi' : t.subtype
      out.push({ role: 'employe_terrain', subtype: t.subtype, email: `${slug}${i}@demo.example.com`, first, last })
    }
  }
  for (let i = 2; i <= 1 + EXTRA_MAITRES_HOTEL; i++) {
    const [first, last] = next()
    out.push({ role: 'maitre_hotel', subtype: null, email: `maitrehotel${i}@demo.example.com`, first, last })
  }
  return out
}

// Flotte fictive de 4 véhicules.
export const VEHICLES: [string, string, string][] = [
  ['Camionnette réfrigérée 1', '1-ABC-123', 'Camionnette réfrigérée'],
  ['Camionnette réfrigérée 2', '1-DEF-456', 'Camionnette réfrigérée'],
  ['Fourgon matériel', '1-GHI-789', 'Fourgon'],
  ['Utilitaire de livraison', '1-JKL-012', 'Utilitaire'],
]

// Articles critiques (10 au maximum) : [nom, nature, unité, stock]
export const CRITICAL_ITEMS: [string, 'materiel' | 'produit', string, number][] = [
  ['Chafing dishes', 'materiel', 'pièce', 40],
  ['Tables rondes', 'materiel', 'pièce', 30],
  ['Chaises', 'materiel', 'pièce', 300],
  ['Nappes blanches', 'materiel', 'pièce', 120],
  ['Verres à vin', 'materiel', 'pièce', 500],
  ['Saumon fumé', 'produit', 'kg', 25],
  ['Filet de bar', 'produit', 'kg', 30],
  ['Foie gras', 'produit', 'kg', 8],
  ['Champagne', 'produit', 'bouteille', 80],
  ['Parasols', 'materiel', 'pièce', 25],
]
