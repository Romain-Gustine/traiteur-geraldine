-- Phase 0 : rôles, profils et fonctions d'aide à la sécurité (RLS).

create type user_role as enum (
  'admin_ceo', 'commercial', 'rh_logistique', 'responsable_cuisine',
  'maitre_hotel', 'employe_terrain', 'facturation'
);

create type field_subtype as enum ('chauffeur', 'cuisinier', 'serveur', 'flexi_job');

create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  first_name text not null,
  last_name text not null,
  role user_role not null,
  -- Sous-type, uniquement pour le rôle employe_terrain
  field_subtype field_subtype,
  created_at timestamptz not null default now(),
  constraint profiles_subtype_only_for_field check (
    (role = 'employe_terrain') or field_subtype is null
  )
);

-- Fonctions security definer : évitent la récursion de RLS sur profiles.
create function app_role() returns user_role
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid()
$$;

-- Les rôles qui gèrent les dossiers et devis (US12).
create function can_manage_events() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(app_role() in ('admin_ceo', 'commercial'), false)
$$;

-- Les rôles habilités à voir prix et montants (US5, US1, US3 : jamais les rôles terrain).
create function has_finance_access() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(app_role() in ('admin_ceo', 'commercial', 'facturation'), false)
$$;

alter table profiles enable row level security;

create policy profiles_select_own on profiles for select to authenticated
  using (id = auth.uid() or app_role() = 'admin_ceo');
create policy profiles_admin_write on profiles for all to authenticated
  using (app_role() = 'admin_ceo') with check (app_role() = 'admin_ceo');
