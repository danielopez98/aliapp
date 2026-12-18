-- =====================================================================
-- Aliapp · Fase 3: listas compartidas, fechas importantes y estado de ánimo
-- ---------------------------------------------------------------------
-- Todas las tablas admiten escrituras "offline" (el cliente genera el id y
-- envía updated_at = momento del cambio). Los conflictos se resuelven por
-- updated_at: gana la versión más reciente (last-write-wins).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Funciones comunes de sincronización
-- ---------------------------------------------------------------------

-- INSERT: autor = auth.uid(); created_at = now(); updated_at = momento del
-- cambio enviado por el cliente (nunca en el futuro).
create or replace function public.sync_before_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    new.created_by := auth.uid();
  end if;
  new.created_at := now();
  if new.updated_at is null or new.updated_at > now() then
    new.updated_at := now();
  end if;
  return new;
end;
$$;

-- UPDATE: columnas inmutables protegidas y resolución de conflictos.
-- Si el cliente envía un updated_at anterior al guardado, su cambio es
-- más viejo que el del servidor y se descarta (devolver NULL omite la fila).
create or replace function public.sync_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.id := old.id;
  new.couple_id := old.couple_id;
  new.created_by := old.created_by;
  new.created_at := old.created_at;

  if new.updated_at is distinct from old.updated_at then
    if new.updated_at < old.updated_at then
      return null; -- cambio obsoleto: gana el del servidor
    end if;
    if new.updated_at > now() then
      new.updated_at := now();
    end if;
  else
    new.updated_at := now();
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------
create table if not exists public.lists (
  id          uuid primary key default gen_random_uuid(),
  couple_id   uuid not null references public.couples (id) on delete cascade,
  created_by  uuid not null references public.profiles (id) on delete cascade,
  title       text not null check (char_length(btrim(title)) between 1 and 80),
  kind        text not null default 'other'
              check (kind in ('shopping', 'todo', 'date_ideas', 'other')),
  position    double precision not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.list_items (
  id          uuid primary key default gen_random_uuid(),
  couple_id   uuid not null references public.couples (id) on delete cascade,
  list_id     uuid not null references public.lists (id) on delete cascade,
  created_by  uuid not null references public.profiles (id) on delete cascade,
  text        text not null check (char_length(btrim(text)) between 1 and 300),
  done        boolean not null default false,
  done_by     uuid references public.profiles (id) on delete set null,
  done_at     timestamptz,
  position    double precision not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.important_dates (
  id             uuid primary key default gen_random_uuid(),
  couple_id      uuid not null references public.couples (id) on delete cascade,
  created_by     uuid not null references public.profiles (id) on delete cascade,
  title          text not null check (char_length(btrim(title)) between 1 and 80),
  kind           text not null default 'special'
                 check (kind in ('anniversary', 'birthday', 'special')),
  event_date     date not null,
  yearly         boolean not null default true,
  remind_same_day   boolean not null default true,
  remind_day_before boolean not null default false,
  remind_week_before boolean not null default false,
  notes          text check (notes is null or char_length(notes) <= 500),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table if not exists public.moods (
  id          uuid primary key,
  couple_id   uuid not null references public.couples (id) on delete cascade,
  created_by  uuid not null references public.profiles (id) on delete cascade,
  mood_date   date not null,
  emoji       text not null check (char_length(emoji) between 1 and 16),
  note        text check (note is null or char_length(note) <= 280),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint moods_one_per_day unique (created_by, mood_date)
);

-- El ítem debe pertenecer a una lista de la misma pareja.
create or replace function public.list_items_same_couple()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.lists where id = new.list_id and couple_id = new.couple_id
  ) then
    raise exception 'LIST_MISMATCH' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Índices
-- ---------------------------------------------------------------------
create index if not exists lists_couple_idx on public.lists (couple_id, position);
create index if not exists list_items_couple_idx on public.list_items (couple_id, list_id, position);
create index if not exists list_items_list_idx on public.list_items (list_id);
create index if not exists important_dates_couple_idx on public.important_dates (couple_id, event_date);
create index if not exists moods_couple_date_idx on public.moods (couple_id, mood_date desc);

-- ---------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['lists', 'list_items', 'important_dates', 'moods'] loop
    execute format('drop trigger if exists trg_%1$s_sync_insert on public.%1$I', t);
    execute format(
      'create trigger trg_%1$s_sync_insert before insert on public.%1$I
         for each row execute function public.sync_before_insert()', t);
    execute format('drop trigger if exists trg_%1$s_sync_update on public.%1$I', t);
    execute format(
      'create trigger trg_%1$s_sync_update before update on public.%1$I
         for each row execute function public.sync_before_update()', t);
  end loop;
end;
$$;

drop trigger if exists trg_list_items_same_couple on public.list_items;
create trigger trg_list_items_same_couple before insert or update of list_id on public.list_items
  for each row execute function public.list_items_same_couple();

-- ---------------------------------------------------------------------
-- RLS: solo los miembros de la pareja (vinculada) leen y escriben
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['lists', 'list_items', 'important_dates'] loop
    execute format('alter table public.%I enable row level security', t);

    execute format('drop policy if exists %1$s_select on public.%1$I', t);
    execute format(
      'create policy %1$s_select on public.%1$I for select to authenticated
         using (couple_id = public.current_couple_id())', t);

    execute format('drop policy if exists %1$s_insert on public.%1$I', t);
    execute format(
      'create policy %1$s_insert on public.%1$I for insert to authenticated
         with check (couple_id = public.current_couple_id()
                     and public.is_linked_member(couple_id)
                     and created_by = auth.uid())', t);

    execute format('drop policy if exists %1$s_update on public.%1$I', t);
    execute format(
      'create policy %1$s_update on public.%1$I for update to authenticated
         using (couple_id = public.current_couple_id())
         with check (couple_id = public.current_couple_id())', t);

    execute format('drop policy if exists %1$s_delete on public.%1$I', t);
    execute format(
      'create policy %1$s_delete on public.%1$I for delete to authenticated
         using (couple_id = public.current_couple_id())', t);
  end loop;
end;
$$;

-- moods: ambos leen; cada uno solo escribe el suyo.
alter table public.moods enable row level security;

drop policy if exists moods_select on public.moods;
create policy moods_select on public.moods
  for select to authenticated using (couple_id = public.current_couple_id());

drop policy if exists moods_insert on public.moods;
create policy moods_insert on public.moods
  for insert to authenticated
  with check (couple_id = public.current_couple_id()
              and public.is_linked_member(couple_id)
              and created_by = auth.uid());

drop policy if exists moods_update on public.moods;
create policy moods_update on public.moods
  for update to authenticated
  using (created_by = auth.uid()) with check (created_by = auth.uid());

drop policy if exists moods_delete on public.moods;
create policy moods_delete on public.moods
  for delete to authenticated using (created_by = auth.uid());

-- ---------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['lists', 'list_items', 'important_dates', 'moods'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
    -- Los DELETE llegan con la clave primaria para poder quitarlos de la caché.
    execute format('alter table public.%I replica identity full', t);
  end loop;
end;
$$;
