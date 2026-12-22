-- Schéma SQL volontairement portable (SQLite aujourd'hui, PostgreSQL plus tard) :
--  * identifiants texte (UUID générés par le serveur), dates et heures en texte ISO,
--  * montants en centimes entiers (pas de virgule flottante pour l'argent),
--  * pas de fonction ni de trigger propres à SQLite : la référence et l'historique sont gérés par le serveur.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin_ceo','commercial','rh_logistique','responsable_cuisine','maitre_hotel','employe_terrain','facturation','responsable_evenementiel')),
  field_subtype TEXT CHECK (field_subtype IN ('chauffeur','cuisinier','serveur','flexi_job')),
  can_lead INTEGER NOT NULL DEFAULT 0, -- 6.2 : flexi-job habitué à tenir le poste de maître d'hôtel
  created_at TEXT NOT NULL,
  CHECK (role = 'employe_terrain' OR field_subtype IS NULL)
);

-- Sessions : seul le hachage du jeton est stocké ; le jeton lui-même vit dans un cookie httpOnly.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE clients (
  id TEXT PRIMARY KEY,
  last_name TEXT NOT NULL,
  first_name TEXT NOT NULL,
  company TEXT,
  phone TEXT,
  email TEXT,
  source TEXT CHECK (source IN ('facebook','instagram','site_web','recommandation','client_fidele','salon','autre')), -- 6.7 : origine du client
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX clients_email_unique ON clients (email);

CREATE TABLE products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  unit TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

-- Prix SÉPARÉS du catalogue : l'API ne les renvoie qu'aux rôles habilités.
CREATE TABLE product_prices (
  product_id TEXT PRIMARY KEY REFERENCES products (id) ON DELETE CASCADE,
  sale_price_cents INTEGER NOT NULL CHECK (sale_price_cents >= 0),
  min_price_cents INTEGER NOT NULL CHECK (min_price_cents >= 0),
  CHECK (min_price_cents <= sale_price_cents)
);

-- Un compteur par année pour la référence EV-AAAA-NNNN (attribuée par le serveur).
CREATE TABLE reference_counters (
  year INTEGER PRIMARY KEY,
  last_value INTEGER NOT NULL
);

CREATE TABLE events (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'demande' CHECK (status IN ('demande','devis','commande','en_cours','cloture','refuse')),
  client_id TEXT REFERENCES clients (id),
  event_date TEXT,                 -- AAAA-MM-JJ
  start_time TEXT,                 -- HH:MM ; horaires stockés UNIQUEMENT ici (US6-6)
  end_time TEXT,
  location TEXT,
  guest_count INTEGER CHECK (guest_count > 0),
  service_type TEXT CHECK (service_type IN ('buffet_froid','buffet_chaud','mariage','evenement_entreprise','reception_sur_mesure','livraison')),
  notes TEXT,
  onsite_contact TEXT,             -- US1 : contact sur place (nom et téléphone), utile au terrain
  follow_up_on TEXT,               -- 6.7 : date de la prochaine relance (prospection ou devis)
  departed_at TEXT,                -- 6.8 : départ de la cuisine centrale
  departed_by TEXT REFERENCES users (id),
  departure_note TEXT,             -- 6.8 : listes incomplètes au moment du départ (avertissement visible)
  archived_at TEXT,                -- dossier terminé rangé dans les archives (toujours consultable)
  created_by TEXT REFERENCES users (id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  -- US12-3 : pas de statut au-delà de « demande » sans les champs obligatoires.
  CHECK (status = 'demande' OR (client_id IS NOT NULL AND event_date IS NOT NULL AND location IS NOT NULL AND guest_count IS NOT NULL AND service_type IS NOT NULL))
);
CREATE INDEX events_date_idx ON events (event_date);

-- Un seul devis par dossier (hypothèse) : ses lignes référencent directement le dossier.
CREATE TABLE quote_lines (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products (id),
  label TEXT NOT NULL,
  quantity REAL NOT NULL CHECK (quantity > 0),
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX quote_lines_event_idx ON quote_lines (event_id);

CREATE TABLE quote_line_prices (
  quote_line_id TEXT PRIMARY KEY REFERENCES quote_lines (id) ON DELETE CASCADE,
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
  min_price_cents INTEGER NOT NULL DEFAULT 0 -- 6.3 : minimum en vigueur quand la ligne a été ajoutée ; un nouveau prix ne touche que les futurs devis
);

-- US4B-3 : dérogations de prix, ligne par ligne. Une dérogation porte sur UN prix précis (price_cents) :
-- si le prix de la ligne change, elle passe à « tombee ». Le minimum au moment de la décision est conservé.
CREATE TABLE price_overrides (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  quote_line_id TEXT NOT NULL REFERENCES quote_lines (id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('demandee','accordee','refusee','tombee')),
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),      -- prix demandé, puis accordé
  min_price_cents INTEGER NOT NULL CHECK (min_price_cents >= 0), -- minimum au moment de la demande / de la décision
  kind TEXT CHECK (kind IN ('cadeau','client_particulier','autre')), -- 6.3 : motif de la demande
  request_reason TEXT,
  requested_by TEXT REFERENCES users (id),
  requested_at TEXT,
  approved_by TEXT REFERENCES users (id),
  approved_at TEXT,
  reason TEXT,                                                -- motif du CEO, obligatoire à l'octroi
  CHECK (status <> 'accordee' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL AND reason IS NOT NULL AND reason <> ''))
);
CREATE INDEX price_overrides_line_idx ON price_overrides (quote_line_id);
CREATE INDEX price_overrides_event_idx ON price_overrides (event_id);

-- Historique : un enregistrement par champ modifié, écrit par le serveur dans la même transaction que la modification.
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  table_name TEXT NOT NULL,
  record_id TEXT NOT NULL,
  event_id TEXT,
  field TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT,
  changed_by TEXT,
  changed_at TEXT NOT NULL
);
CREATE INDEX audit_log_event_idx ON audit_log (event_id, changed_at);

-- ===================== US4A : faisabilité =====================
-- US3 : absences (créée dès US4A pour que les contrôles fonctionnent ; l'écran de saisie arrive avec US3).
-- Seules les absences « validee » bloquent la faisabilité (US4A) et les affectations (US7).
-- Pour un flexi-job, la même table sert à déclarer des disponibilités (type « disponibilite ») : un flexi-job n'est compté
-- en renfort que les jours couverts par une disponibilité validée (hypothèse, voir docs/hypotheses.md).
CREATE TABLE absences (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('conge','indisponibilite','autre','disponibilite')),
  status TEXT NOT NULL DEFAULT 'demandee' CHECK (status IN ('demandee','validee','refusee','annulee')),
  comment TEXT,
  requested_by TEXT REFERENCES users (id),   -- différent de user_id quand les RH encodent pour l'employé
  created_at TEXT NOT NULL,
  decided_by TEXT REFERENCES users (id),
  decided_at TEXT,
  decision_reason TEXT,
  CHECK (end_date >= start_date)
);
CREATE INDEX absences_user_idx ON absences (user_id, start_date);

CREATE TABLE vehicles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  plate TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL
);

-- Articles critiques (10 au maximum) : matériel et produits, avec quantité en stock.
CREATE TABLE critical_items (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('materiel','produit')),
  unit TEXT NOT NULL,
  stock_quantity REAL NOT NULL CHECK (stock_quantity >= 0)
);

-- Besoins du dossier : proposés par la règle de src/domain/feasibility.ts, modifiables par le commercial (customized = 1).
CREATE TABLE event_needs (
  event_id TEXT PRIMARY KEY REFERENCES events (id) ON DELETE CASCADE,
  serveur INTEGER NOT NULL CHECK (serveur >= 0),
  chauffeur INTEGER NOT NULL CHECK (chauffeur >= 0),
  vehicule INTEGER NOT NULL CHECK (vehicule >= 0),
  customized INTEGER NOT NULL DEFAULT 0,
  updated_by TEXT REFERENCES users (id),
  updated_at TEXT NOT NULL
);

CREATE TABLE event_item_needs (
  event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES critical_items (id),
  quantity REAL NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (event_id, item_id)
);

-- US4A : forçage de la faisabilité par admin_ceo (qui, quand, motif, manques constatés).
CREATE TABLE feasibility_overrides (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  approved_by TEXT NOT NULL REFERENCES users (id),
  justification TEXT NOT NULL CHECK (justification <> ''),
  shortages TEXT NOT NULL,   -- JSON : manques constatés au moment du forçage
  at TEXT NOT NULL
);
CREATE INDEX feasibility_overrides_event_idx ON feasibility_overrides (event_id);

-- ===================== US7 : affectations =====================
-- Une affectation est stockée UNE SEULE fois ; fiche (US1), planning (US5), tableau de bord (US10) la lisent ici.
-- Une ligne = une personne (user_id) et/ou un véhicule (vehicle_id). role_on_event : poste tenu sur l'événement.
CREATE TABLE assignments (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  user_id TEXT REFERENCES users (id),
  vehicle_id TEXT REFERENCES vehicles (id),
  role_on_event TEXT CHECK (role_on_event IN ('serveur','chauffeur','maitre_hotel')),
  start_time TEXT,             -- 6.2 : heures de CETTE personne, encodées par les RH (vides = heures proposées)
  end_time TEXT,
  forced_reason TEXT,          -- motif du forçage par admin_ceo si un conflit a été passé outre
  created_by TEXT REFERENCES users (id),
  created_at TEXT NOT NULL,
  CHECK (user_id IS NOT NULL OR vehicle_id IS NOT NULL),
  CHECK (user_id IS NULL OR role_on_event IS NOT NULL)
);
CREATE UNIQUE INDEX assignments_event_user_unique ON assignments (event_id, user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX assignments_event_vehicle_unique ON assignments (event_id, vehicle_id) WHERE vehicle_id IS NOT NULL;
CREATE INDEX assignments_user_idx ON assignments (user_id);

-- 6.2 : heures du personnel sans événement (cuisiniers fixes, dépôt…). Un flexi-job « cuisinier » est planifié ici, un jour en cuisine.
CREATE TABLE work_shifts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  place TEXT NOT NULL CHECK (place IN ('cuisine','depot','bureau')),
  created_by TEXT REFERENCES users (id),
  created_at TEXT NOT NULL,
  UNIQUE (user_id, day)
);
CREATE INDEX work_shifts_day_idx ON work_shifts (day);

-- ===================== US6 : modification d'une commande =====================
-- Paramètres modifiables sans toucher au code (ex. modification_deadline_hours = 24).
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Au-delà de la date limite, la modification d'un commercial devient une demande en attente d'accord de admin_ceo.
CREATE TABLE change_requests (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  requested_by TEXT NOT NULL REFERENCES users (id),
  requested_at TEXT NOT NULL,
  payload TEXT NOT NULL,          -- JSON : le changement demandé (champs et lignes)
  summary TEXT NOT NULL,          -- JSON : description lisible (ancienne → nouvelle valeur), prix compris : réservée aux rôles commerciaux
  status TEXT NOT NULL DEFAULT 'en_attente' CHECK (status IN ('en_attente','acceptee','refusee')),
  decided_by TEXT REFERENCES users (id),
  decided_at TEXT,
  decision_reason TEXT,
  CHECK (status <> 'refusee' OR (decision_reason IS NOT NULL AND decision_reason <> ''))
);
CREATE INDEX change_requests_status_idx ON change_requests (status, requested_at);
CREATE INDEX change_requests_event_idx ON change_requests (event_id);

-- ===================== US8 : facturation =====================
-- TVA par catégorie de produit, configurable (valeurs par défaut à confirmer, docs/hypotheses.md).
CREATE TABLE vat_rates (
  category TEXT PRIMARY KEY,
  rate_percent REAL NOT NULL CHECK (rate_percent >= 0 AND rate_percent <= 100)
);

-- Séquence annuelle des numéros de facture (attribuée par le serveur, dans la transaction d'émission).
CREATE TABLE invoice_counters (
  year INTEGER PRIMARY KEY,
  last_value INTEGER NOT NULL
);

-- Une facture par événement clôturé, générée automatiquement à la clôture (6.3). Les lignes sont COPIÉES au moment de l'émission (quantités et prix finaux).
-- Données financières : lues uniquement par les routes réservées à facturation et admin_ceo.
CREATE TABLE invoices (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL UNIQUE REFERENCES events (id),
  number TEXT NOT NULL UNIQUE,
  issued_on TEXT NOT NULL,        -- AAAA-MM-JJ
  issued_by TEXT REFERENCES users (id),
  created_at TEXT NOT NULL,
  customer TEXT NOT NULL,         -- libellé du client au moment de l'émission
  total_excl_cents INTEGER NOT NULL,
  total_vat_cents INTEGER NOT NULL,
  total_incl_cents INTEGER NOT NULL,
  sent_at TEXT,                   -- transmise au client par la facturation (avant : « à facturer »)
  exported_at TEXT
);

CREATE TABLE invoice_lines (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES invoices (id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  label TEXT NOT NULL,
  category TEXT NOT NULL,
  quantity REAL NOT NULL,
  unit_price_cents INTEGER NOT NULL,
  vat_rate REAL NOT NULL,
  total_cents INTEGER NOT NULL
);
CREATE INDEX invoice_lines_invoice_idx ON invoice_lines (invoice_id);

-- ===================== US2 : rapport d'événement (table créée avec US8, qui le consulte avant l'émission) =====================
-- Un rapport par événement, rédigé par le maître d'hôtel affecté. Brouillon, puis « Envoyer le rapport ».
CREATE TABLE event_reports (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL UNIQUE REFERENCES events (id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES users (id),
  course TEXT,            -- déroulement
  client_remarks TEXT,    -- remarques du client
  gaps TEXT,              -- écarts constatés (quantités, horaires)
  status TEXT NOT NULL DEFAULT 'brouillon' CHECK (status IN ('brouillon','envoye')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sent_at TEXT
);

-- 6.5 : incidents ajoutés par le maître d'hôtel ou le responsable événementiel, avec leur nature : les RH et la logistique ne
-- lisent que ceux qui les concernent (livraison, matériel, personnel).
CREATE TABLE event_incidents (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('livraison','materiel','personnel','cuisine','client','autre')),
  body TEXT NOT NULL CHECK (body <> ''),
  author_id TEXT NOT NULL REFERENCES users (id),
  created_at TEXT NOT NULL
);
CREATE INDEX event_incidents_event_idx ON event_incidents (event_id);

-- 6.5 : photos des rapports. Le fichier est sur le disque du serveur ; seul son nom, attribué par le serveur, est en base.
CREATE TABLE report_photos (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  file TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  added_by TEXT NOT NULL REFERENCES users (id),
  added_at TEXT NOT NULL
);
CREATE INDEX report_photos_event_idx ON report_photos (event_id);

-- ===================== US9 : achats et préparations =====================
-- Aucun prix dans ces tables : la cuisine ne voit jamais de montant de dossier.
CREATE TABLE suppliers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  contact TEXT
);

CREATE TABLE ingredients (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  unit TEXT NOT NULL,
  stock REAL NOT NULL DEFAULT 0 CHECK (stock >= 0),
  min_stock REAL NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
  supplier_id TEXT REFERENCES suppliers (id)
);

-- Fiche recette d'un produit du catalogue : « complete » = la cuisine l'a validée. Une fiche absente, vide ou non complète
-- BLOQUE le calcul du produit concerné (jamais de calcul partiel silencieux).
CREATE TABLE recipes (
  product_id TEXT PRIMARY KEY REFERENCES products (id) ON DELETE CASCADE,
  complete INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE recipe_ingredients (
  product_id TEXT NOT NULL REFERENCES products (id) ON DELETE CASCADE,
  ingredient_id TEXT NOT NULL REFERENCES ingredients (id),
  quantity_per_portion REAL NOT NULL CHECK (quantity_per_portion > 0),
  PRIMARY KEY (product_id, ingredient_id)
);

-- Dernière liste générée pour une période : sert à afficher les écarts après une modification de commande (US6).
CREATE TABLE purchase_snapshots (
  id TEXT PRIMARY KEY,
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  generated_at TEXT NOT NULL,
  generated_by TEXT REFERENCES users (id),
  payload TEXT NOT NULL      -- JSON : préparations et achats au moment de la génération
);
CREATE INDEX purchase_snapshots_period_idx ON purchase_snapshots (period_start, period_end, generated_at);

CREATE TABLE purchase_order_counters (
  year INTEGER PRIMARY KEY,
  last_value INTEGER NOT NULL
);

-- Un bon de commande par fournisseur, généré sans ressaisie à partir de la liste d'achats.
CREATE TABLE purchase_orders (
  id TEXT PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,
  supplier_id TEXT NOT NULL REFERENCES suppliers (id),
  status TEXT NOT NULL DEFAULT 'brouillon' CHECK (status IN ('brouillon','envoye')),
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  created_by TEXT REFERENCES users (id),
  created_at TEXT NOT NULL,
  sent_at TEXT
);

CREATE TABLE purchase_order_lines (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES purchase_orders (id) ON DELETE CASCADE,
  ingredient_id TEXT NOT NULL REFERENCES ingredients (id),
  quantity REAL NOT NULL CHECK (quantity > 0)
);
CREATE INDEX purchase_order_lines_order_idx ON purchase_order_lines (order_id);

-- ===================== Notifications dans l'application (US6, US3, US2, US7…) =====================
-- Pas d'e-mail : une cloche dans l'en-tête, une liste lue / non lue, un lien vers le dossier.
-- Le texte ne contient JAMAIS de donnée financière (il peut être lu par le terrain).
CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  event_id TEXT REFERENCES events (id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,          -- une ligne par information, séparées par un retour à la ligne
  created_at TEXT NOT NULL,
  read_at TEXT
);
CREATE INDEX notifications_user_idx ON notifications (user_id, read_at, created_at);

-- ===================== V2 : retours du CEO (6 novembre) =====================
-- 6.7 : suivi du devis envoyé au client. « À relancer » n'est pas stocké : il se calcule avec events.follow_up_on.
CREATE TABLE quote_tracking (
  event_id TEXT PRIMARY KEY REFERENCES events (id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('envoye','accepte','refuse')),
  sent_at TEXT,
  reason TEXT,                     -- motif du refus du client
  updated_by TEXT REFERENCES users (id),
  updated_at TEXT NOT NULL
);

-- 6.7 : relances faites, avec ce que le client a répondu.
CREATE TABLE follow_ups (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  note TEXT NOT NULL,
  next_on TEXT,
  by_id TEXT REFERENCES users (id),
  at TEXT NOT NULL
);
CREATE INDEX follow_ups_event_idx ON follow_ups (event_id);

-- 6.8 : contrôles au moment du départ. La case vaut pour une quantité précise : si elle change, la ligne est à revérifier.
CREATE TABLE checklist_marks (
  event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  list TEXT NOT NULL CHECK (list IN ('cuisine','materiel')),
  item_key TEXT NOT NULL,
  quantity REAL NOT NULL,
  checked_by TEXT REFERENCES users (id),
  checked_at TEXT NOT NULL,
  PRIMARY KEY (event_id, list, item_key)
);
