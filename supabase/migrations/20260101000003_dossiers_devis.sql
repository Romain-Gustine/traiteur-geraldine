-- Phase 1 (US12) : dossier d'événement, lignes de devis, référence, historique.

create type event_status as enum ('demande', 'devis', 'commande', 'en_cours', 'cloture');
create type service_type as enum (
  'buffet_froid', 'buffet_chaud', 'mariage', 'evenement_entreprise',
  'reception_sur_mesure', 'livraison'
);

-- Compteur annuel : base de la référence EV-AAAA-NNNN (une « séquence » par année).
create table reference_counters (
  year int primary key,
  last_value int not null default 0
);
alter table reference_counters enable row level security; -- aucune policy : interne

create table events (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,                       -- attribuée par le trigger
  status event_status not null default 'demande',
  client_id uuid references clients (id),
  event_date date,
  -- Horaires stockés UNIQUEMENT ici (US6-6) : devis, planning et fiche les lisent.
  start_time time,
  end_time time,
  location text,
  guest_count int check (guest_count > 0),
  service_type service_type,
  notes text,
  created_by uuid references profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- US12-3 : on ne passe pas au-delà de « demande » sans les champs obligatoires.
  constraint events_required_beyond_demande check (
    status = 'demande' or (
      client_id is not null and event_date is not null and location is not null
      and guest_count is not null and service_type is not null
    )
  )
);
create index events_date_idx on events (event_date);
create index events_status_idx on events (status);

-- Un seul devis par dossier (hypothèse) : ses lignes référencent directement le dossier.
create table quote_lines (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events (id) on delete cascade,
  product_id uuid not null references products (id),
  label text not null,                                  -- nom du produit au moment de la saisie
  quantity numeric(10, 2) not null check (quantity > 0),
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index quote_lines_event_idx on quote_lines (event_id);

-- Prix de la ligne : table séparée, mêmes protections financières que product_prices.
create table quote_line_prices (
  quote_line_id uuid primary key references quote_lines (id) on delete cascade,
  unit_price numeric(10, 2) not null check (unit_price >= 0)
);

-- Historique des modifications.
create table audit_log (
  id bigint generated always as identity primary key,
  table_name text not null,
  record_id uuid not null,
  event_id uuid,                                        -- dossier concerné (pour l'afficher sur la fiche)
  field text not null,
  old_value text,
  new_value text,
  changed_by uuid,
  changed_at timestamptz not null default now()
);
create index audit_log_event_idx on audit_log (event_id, changed_at desc);

-- ---------- Référence EV-AAAA-NNNN attribuée par la base ----------
create function assign_event_reference() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  y int := extract(year from (now() at time zone 'Europe/Brussels'))::int;
  n int;
begin
  insert into reference_counters (year, last_value) values (y, 1)
    on conflict (year) do update set last_value = reference_counters.last_value + 1
    returning last_value into n;
  new.reference := 'EV-' || y || '-' || lpad(n::text, 4, '0');
  return new;
end $$;
create trigger events_assign_reference before insert on events
  for each row execute function assign_event_reference();

-- La référence ne change jamais ; updated_at suit chaque modification.
create function events_guard_update() returns trigger
language plpgsql as $$
begin
  if new.reference is distinct from old.reference then
    raise exception 'La référence d''un dossier ne peut pas être modifiée.';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger events_guard_update before update on events
  for each row execute function events_guard_update();

-- ---------- Historique : un enregistrement par champ modifié ----------
create function audit_changes() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o jsonb := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end;
  n jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end;
  rec jsonb := case when tg_op = 'DELETE' then o else n end;
  rec_id uuid;
  ev_id uuid;
  k text;
begin
  if tg_table_name = 'events' then
    rec_id := (rec ->> 'id')::uuid; ev_id := rec_id;
  elsif tg_table_name = 'quote_lines' then
    rec_id := (rec ->> 'id')::uuid; ev_id := (rec ->> 'event_id')::uuid;
  else -- quote_line_prices
    rec_id := (rec ->> 'quote_line_id')::uuid;
    select event_id into ev_id from quote_lines where id = rec_id;
  end if;

  if tg_op <> 'UPDATE' then
    insert into audit_log (table_name, record_id, event_id, field, old_value, new_value, changed_by)
    values (tg_table_name, rec_id, ev_id,
            case tg_op when 'INSERT' then '(création)' else '(suppression)' end,
            null, null, auth.uid());
    -- Création/suppression d'un prix de ligne : on trace aussi le montant
    -- (l'historique n'est lisible que par admin_ceo et commercial).
    if tg_table_name = 'quote_line_prices' then
      insert into audit_log (table_name, record_id, event_id, field, old_value, new_value, changed_by)
      values (tg_table_name, rec_id, ev_id, 'unit_price',
              o ->> 'unit_price', n ->> 'unit_price', auth.uid());
    end if;
    return null;
  end if;

  for k in select jsonb_object_keys(n) loop
    if k <> 'updated_at' and (o -> k) is distinct from (n -> k) then
      insert into audit_log (table_name, record_id, event_id, field, old_value, new_value, changed_by)
      values (tg_table_name, rec_id, ev_id, k, o ->> k, n ->> k, auth.uid());
    end if;
  end loop;
  return null;
end $$;

create trigger events_audit after insert or update or delete on events
  for each row execute function audit_changes();
create trigger quote_lines_audit after insert or update or delete on quote_lines
  for each row execute function audit_changes();
create trigger quote_line_prices_audit after insert or update or delete on quote_line_prices
  for each row execute function audit_changes();

-- ---------- RLS ----------
alter table events enable row level security;
alter table quote_lines enable row level security;
alter table quote_line_prices enable row level security;
alter table audit_log enable row level security;

create policy events_manage on events for all to authenticated
  using (can_manage_events()) with check (can_manage_events());
create policy quote_lines_manage on quote_lines for all to authenticated
  using (can_manage_events()) with check (can_manage_events());
-- Prix des lignes : jamais lisibles par les rôles terrain.
create policy quote_line_prices_manage on quote_line_prices for all to authenticated
  using (can_manage_events()) with check (can_manage_events());
-- Historique : lecture seule, admin_ceo et commercial. Les écritures passent par les triggers.
create policy audit_log_read on audit_log for select to authenticated
  using (app_role() in ('admin_ceo', 'commercial'));
