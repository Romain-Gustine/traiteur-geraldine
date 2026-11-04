-- Phase 0 : clients, catalogue produits, et prix SÉPARÉS du catalogue.
-- Les prix vivent dans une table dédiée protégée par RLS : un rôle terrain
-- ne peut donc jamais les lire, même en appelant l'API directement.

create table clients (
  id uuid primary key default gen_random_uuid(),
  last_name text not null,
  first_name text not null,
  company text,
  phone text,
  email text,
  created_at timestamptz not null default now()
);
create unique index clients_email_unique on clients (lower(email)) where email is not null;

create table products (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  category text not null,
  unit text not null,           -- ex. « personne », « pièce », « kg »
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table product_prices (
  product_id uuid primary key references products (id) on delete cascade,
  sale_price numeric(10, 2) not null check (sale_price >= 0),
  -- Prix minimum (US4B) : contrôlé en Phase 2
  min_price numeric(10, 2) not null check (min_price >= 0),
  constraint min_price_below_sale check (min_price <= sale_price)
);

alter table clients enable row level security;
alter table products enable row level security;
alter table product_prices enable row level security;

create policy clients_manage on clients for all to authenticated
  using (can_manage_events()) with check (can_manage_events());

-- Le catalogue (sans prix) est lisible par tout utilisateur connecté (menus, US1/US9).
create policy products_read on products for select to authenticated using (true);
create policy products_admin_write on products for all to authenticated
  using (app_role() = 'admin_ceo') with check (app_role() = 'admin_ceo');

create policy product_prices_read on product_prices for select to authenticated
  using (has_finance_access());
-- Hypothèse : le responsable_cuisine pourra modifier le prix minimum en Phase 2 (US4B).
create policy product_prices_admin_write on product_prices for all to authenticated
  using (app_role() = 'admin_ceo') with check (app_role() = 'admin_ceo');
