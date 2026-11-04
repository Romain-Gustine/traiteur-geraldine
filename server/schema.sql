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
  role TEXT NOT NULL CHECK (role IN ('admin_ceo','commercial','rh_logistique','responsable_cuisine','maitre_hotel','employe_terrain','facturation')),
  field_subtype TEXT CHECK (field_subtype IN ('chauffeur','cuisinier','serveur','flexi_job')),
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
  status TEXT NOT NULL DEFAULT 'demande' CHECK (status IN ('demande','devis','commande','en_cours','cloture')),
  client_id TEXT REFERENCES clients (id),
  event_date TEXT,                 -- AAAA-MM-JJ
  start_time TEXT,                 -- HH:MM ; horaires stockés UNIQUEMENT ici (US6-6)
  end_time TEXT,
  location TEXT,
  guest_count INTEGER CHECK (guest_count > 0),
  service_type TEXT CHECK (service_type IN ('buffet_froid','buffet_chaud','mariage','evenement_entreprise','reception_sur_mesure','livraison')),
  notes TEXT,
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
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0)
);

-- US4B-3 : dérogations de prix, ligne par ligne. Une dérogation porte sur UN prix précis (price_cents) :
-- si le prix de la ligne change, elle passe à « tombee ». Le minimum au moment de la décision est conservé.
CREATE TABLE price_overrides (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  quote_line_id TEXT NOT NULL REFERENCES quote_lines (id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('demandee','accordee','tombee')),
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),      -- prix demandé, puis accordé
  min_price_cents INTEGER NOT NULL CHECK (min_price_cents >= 0), -- minimum au moment de la demande / de la décision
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
