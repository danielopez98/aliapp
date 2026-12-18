-- =====================================================================
-- Aliapp · Fase 1: núcleo (perfiles, pareja, invitaciones)
-- ---------------------------------------------------------------------
-- Idempotente en lo posible. Ejecutar en el SQL Editor de Supabase o con
-- `supabase db push`. Requiere el esquema `auth` y `storage` de Supabase.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- Utilidades generales
-- ---------------------------------------------------------------------

-- Mantiene updated_at al día en cada UPDATE.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Impide que el cliente falsifique created_by / created_at en INSERT.
create or replace function public.set_created_by()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    new.created_by := auth.uid();
  end if;
  new.created_at := now();
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------

create table if not exists public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  display_name  text not null check (char_length(btrim(display_name)) between 1 and 60),
  nickname      text check (nickname is null or char_length(nickname) <= 40),
  avatar_path   text check (avatar_path is null or char_length(avatar_path) <= 300),
  last_seen_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists public.couples (
  id          uuid primary key default gen_random_uuid(),
  created_by  uuid not null references public.profiles (id) on delete cascade,
  linked_at   timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.couple_members (
  couple_id   uuid not null references public.couples (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (couple_id, user_id),
  -- Una persona solo puede pertenecer a un espacio de pareja.
  constraint couple_members_user_unique unique (user_id)
);

create table if not exists public.invitations (
  id           uuid primary key default gen_random_uuid(),
  couple_id    uuid not null references public.couples (id) on delete cascade,
  code         text not null check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  created_by   uuid not null references public.profiles (id) on delete cascade,
  expires_at   timestamptz not null,
  redeemed_by  uuid references public.profiles (id) on delete set null,
  redeemed_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint invitations_code_unique unique (code)
);

-- Registro de intentos fallidos de canje (anti fuerza bruta).
create table if not exists public.invitation_attempts (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Índices
-- ---------------------------------------------------------------------
create index if not exists couple_members_couple_idx on public.couple_members (couple_id);
create index if not exists invitations_couple_active_idx
  on public.invitations (couple_id, expires_at desc) where redeemed_at is null;
create index if not exists invitation_attempts_user_idx
  on public.invitation_attempts (user_id, created_at desc);

-- ---------------------------------------------------------------------
-- Triggers updated_at
-- ---------------------------------------------------------------------
drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_couples_updated_at on public.couples;
create trigger trg_couples_updated_at before update on public.couples
  for each row execute function public.set_updated_at();

drop trigger if exists trg_couple_members_updated_at on public.couple_members;
create trigger trg_couple_members_updated_at before update on public.couple_members
  for each row execute function public.set_updated_at();

drop trigger if exists trg_invitations_updated_at on public.invitations;
create trigger trg_invitations_updated_at before update on public.invitations
  for each row execute function public.set_updated_at();

-- Máximo 2 miembros por pareja (defensa en profundidad además del RPC).
create or replace function public.enforce_couple_capacity()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_count int;
begin
  -- Bloquea la fila de la pareja para serializar inserciones concurrentes.
  perform 1 from public.couples where id = new.couple_id for update;
  select count(*) into v_count from public.couple_members where couple_id = new.couple_id;
  if v_count >= 2 then
    raise exception 'COUPLE_FULL' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_couple_members_capacity on public.couple_members;
create trigger trg_couple_members_capacity before insert on public.couple_members
  for each row execute function public.enforce_couple_capacity();

-- Crea el perfil automáticamente al registrarse.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  v_name := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), '');
  if v_name is null then
    v_name := split_part(coalesce(new.email, 'Amor'), '@', 1);
  end if;
  insert into public.profiles (id, display_name)
  values (new.id, left(v_name, 60))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Funciones auxiliares para RLS (security definer evita recursión)
-- ---------------------------------------------------------------------
create or replace function public.current_couple_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select couple_id from public.couple_members where user_id = auth.uid();
$$;

create or replace function public.is_couple_member(p_couple_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.couple_members
    where couple_id = p_couple_id and user_id = auth.uid()
  );
$$;

-- true si p_user es el usuario actual o su pareja.
create or replace function public.is_self_or_partner(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user = auth.uid() or exists (
    select 1
    from public.couple_members me
    join public.couple_members other on other.couple_id = me.couple_id
    where me.user_id = auth.uid() and other.user_id = p_user
  );
$$;

-- Pareja vinculada = espacio con 2 miembros (requerido para el contenido).
create or replace function public.is_linked_member(p_couple_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_couple_member(p_couple_id)
     and (select count(*) from public.couple_members where couple_id = p_couple_id) = 2;
$$;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.profiles            enable row level security;
alter table public.couples             enable row level security;
alter table public.couple_members      enable row level security;
alter table public.invitations         enable row level security;
alter table public.invitation_attempts enable row level security;

-- profiles: ver el propio y el de la pareja; editar solo el propio.
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated using (public.is_self_or_partner(id));

drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles
  for insert to authenticated with check (id = auth.uid());

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- couples: solo miembros leen. Creación y vinculación vía RPC.
drop policy if exists couples_select on public.couples;
create policy couples_select on public.couples
  for select to authenticated using (public.is_couple_member(id));

-- couple_members: solo miembros del mismo espacio.
drop policy if exists couple_members_select on public.couple_members;
create policy couple_members_select on public.couple_members
  for select to authenticated using (couple_id = public.current_couple_id());

-- invitations: solo miembros del espacio las ven; se crean vía RPC.
drop policy if exists invitations_select on public.invitations;
create policy invitations_select on public.invitations
  for select to authenticated using (couple_id = public.current_couple_id());

-- invitation_attempts: sin políticas => inaccesible desde el cliente.

-- Columnas sensibles: el cliente no puede cambiar id/fechas de profiles.
revoke update on public.profiles from authenticated;
grant update (display_name, nickname, avatar_path, last_seen_at) on public.profiles to authenticated;

-- ---------------------------------------------------------------------
-- RPC: lógica sensible en el servidor
-- ---------------------------------------------------------------------

-- Genera un código de 6 caracteres sin caracteres ambiguos (I, O, 0, 1).
create or replace function public.generate_invite_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- 32 símbolos
  v_bytes bytea;
  v_code text := '';
  i int;
begin
  v_bytes := extensions.gen_random_bytes(6);
  for i in 0..5 loop
    -- 256 es múltiplo de 32: distribución uniforme.
    v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1);
  end loop;
  return v_code;
end;
$$;

-- Crea una invitación nueva (invalida las pendientes anteriores).
create or replace function public.issue_invitation(p_couple_id uuid)
returns public.invitations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.invitations;
  v_try int := 0;
begin
  delete from public.invitations
  where couple_id = p_couple_id and redeemed_at is null;

  loop
    v_try := v_try + 1;
    begin
      insert into public.invitations (couple_id, code, created_by, expires_at)
      values (p_couple_id, public.generate_invite_code(), auth.uid(), now() + interval '24 hours')
      returning * into v_inv;
      return v_inv;
    exception when unique_violation then
      if v_try >= 5 then
        raise;
      end if;
    end;
  end loop;
end;
$$;
revoke all on function public.issue_invitation(uuid) from public, anon, authenticated;

-- Crea el espacio de pareja del usuario actual y devuelve el código.
create or replace function public.create_couple()
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_couple_id uuid;
  v_inv public.invitations;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.couple_members where user_id = v_uid) then
    raise exception 'ALREADY_IN_COUPLE' using errcode = 'P0001';
  end if;

  insert into public.couples (created_by) values (v_uid) returning id into v_couple_id;
  insert into public.couple_members (couple_id, user_id) values (v_couple_id, v_uid);
  v_inv := public.issue_invitation(v_couple_id);

  return json_build_object(
    'couple_id', v_couple_id,
    'code', v_inv.code,
    'expires_at', v_inv.expires_at
  );
end;
$$;

-- Genera un código nuevo mientras la pareja aún no está completa.
create or replace function public.regenerate_invitation()
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_couple_id uuid;
  v_inv public.invitations;
begin
  select couple_id into v_couple_id from public.couple_members where user_id = v_uid;
  if v_couple_id is null then
    raise exception 'NOT_IN_COUPLE' using errcode = 'P0001';
  end if;
  if (select count(*) from public.couple_members where couple_id = v_couple_id) >= 2 then
    raise exception 'COUPLE_FULL' using errcode = 'P0001';
  end if;

  v_inv := public.issue_invitation(v_couple_id);
  return json_build_object('couple_id', v_couple_id, 'code', v_inv.code, 'expires_at', v_inv.expires_at);
end;
$$;

-- Canjea un código: une al usuario actual al espacio de pareja.
-- Los códigos inválidos/caducados devuelven {"error": ...} en lugar de lanzar
-- una excepción para que el intento fallido quede registrado (una excepción
-- revertiría también el INSERT en invitation_attempts).
create or replace function public.redeem_invitation(p_code text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_inv public.invitations;
  v_failed int;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  -- Máximo 10 intentos fallidos por hora.
  select count(*) into v_failed from public.invitation_attempts
  where user_id = v_uid and created_at > now() - interval '1 hour';
  if v_failed >= 10 then
    raise exception 'TOO_MANY_ATTEMPTS' using errcode = 'P0001';
  end if;

  if exists (select 1 from public.couple_members where user_id = v_uid) then
    raise exception 'ALREADY_IN_COUPLE' using errcode = 'P0001';
  end if;

  select * into v_inv from public.invitations where code = v_code for update;

  if not found or v_inv.redeemed_at is not null then
    insert into public.invitation_attempts (user_id) values (v_uid);
    return json_build_object('error', 'INVITE_INVALID');
  end if;
  if v_inv.expires_at <= now() then
    insert into public.invitation_attempts (user_id) values (v_uid);
    return json_build_object('error', 'INVITE_EXPIRED');
  end if;
  if v_inv.created_by = v_uid then
    raise exception 'INVITE_OWN' using errcode = 'P0001';
  end if;

  -- El trigger enforce_couple_capacity lanza COUPLE_FULL si ya hay 2.
  insert into public.couple_members (couple_id, user_id) values (v_inv.couple_id, v_uid);

  update public.invitations
     set redeemed_by = v_uid, redeemed_at = now()
   where id = v_inv.id;

  update public.couples set linked_at = now() where id = v_inv.couple_id;

  -- Limpia intentos fallidos previos al tener éxito.
  delete from public.invitation_attempts where user_id = v_uid;

  return json_build_object('couple_id', v_inv.couple_id);
end;
$$;

revoke all on function public.create_couple() from public, anon;
revoke all on function public.regenerate_invitation() from public, anon;
revoke all on function public.redeem_invitation(text) from public, anon;
grant execute on function public.create_couple() to authenticated;
grant execute on function public.regenerate_invitation() to authenticated;
grant execute on function public.redeem_invitation(text) to authenticated;

revoke all on function public.generate_invite_code() from public, anon, authenticated;
revoke all on function public.enforce_couple_capacity() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Storage: bucket privado de avatares (ruta: <user_id>/<archivo>)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists avatars_select on storage.objects;
create policy avatars_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'avatars'
    and public.is_self_or_partner(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists avatars_insert on storage.objects;
create policy avatars_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists avatars_update on storage.objects;
create policy avatars_update on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists avatars_delete on storage.objects;
create policy avatars_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['profiles', 'couples', 'couple_members', 'invitations'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;

-- Necesario para que los eventos UPDATE/DELETE incluyan la fila anterior completa.
alter table public.couple_members replica identity full;
alter table public.invitations    replica identity full;
