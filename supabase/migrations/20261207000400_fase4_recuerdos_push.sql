-- =====================================================================
-- Aliapp · Fase 4: álbum de recuerdos, "Pienso en ti" y notificaciones push
-- ---------------------------------------------------------------------
-- Las notificaciones se disparan desde la base de datos (pg_net) hacia la
-- Edge Function push-dispatch. La URL y el secreto compartido se guardan en
-- Supabase Vault (NO en este archivo): ver README, "Notificaciones push".
-- =====================================================================

-- pg_net (llamadas HTTP) y pg_cron (tareas programadas). Se omiten si el
-- entorno no las ofrece (p. ej. las pruebas locales con PGlite).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Zona horaria de la pareja (para enviar recordatorios a las 9:00 locales)
-- ---------------------------------------------------------------------
alter table public.couples
  add column if not exists timezone text not null default 'America/Mexico_City';

create or replace function public.set_couple_timezone(p_timezone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    raise exception 'INVALID_TIMEZONE' using errcode = 'P0001';
  end if;
  update public.couples set timezone = p_timezone
   where id = public.current_couple_id() and timezone is distinct from p_timezone;
end;
$$;
revoke all on function public.set_couple_timezone(text) from public, anon;
grant execute on function public.set_couple_timezone(text) to authenticated;

-- ---------------------------------------------------------------------
-- "Pienso en ti"
-- ---------------------------------------------------------------------
create table if not exists public.thinking_of_you (
  id          uuid primary key default gen_random_uuid(),
  couple_id   uuid not null references public.couples (id) on delete cascade,
  created_by  uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists thinking_of_you_couple_idx
  on public.thinking_of_you (couple_id, created_at desc);

-- Evita ráfagas: como mucho uno cada 5 segundos por persona.
create or replace function public.thinking_rate_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.thinking_of_you
    where created_by = new.created_by and created_at > now() - interval '5 seconds'
  ) then
    raise exception 'TOO_FAST' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_thinking_created_by on public.thinking_of_you;
create trigger trg_thinking_created_by before insert on public.thinking_of_you
  for each row execute function public.set_created_by();
drop trigger if exists trg_thinking_rate_limit on public.thinking_of_you;
create trigger trg_thinking_rate_limit before insert on public.thinking_of_you
  for each row execute function public.thinking_rate_limit();

alter table public.thinking_of_you enable row level security;
drop policy if exists thinking_select on public.thinking_of_you;
create policy thinking_select on public.thinking_of_you
  for select to authenticated using (couple_id = public.current_couple_id());
drop policy if exists thinking_insert on public.thinking_of_you;
create policy thinking_insert on public.thinking_of_you
  for insert to authenticated
  with check (couple_id = public.current_couple_id()
              and public.is_linked_member(couple_id)
              and created_by = auth.uid());
revoke update, delete on public.thinking_of_you from authenticated, anon;

-- ---------------------------------------------------------------------
-- Álbum de recuerdos
-- ---------------------------------------------------------------------
create table if not exists public.memories (
  id           uuid primary key,
  couple_id    uuid not null references public.couples (id) on delete cascade,
  created_by   uuid not null references public.profiles (id) on delete cascade,
  image_path   text not null check (char_length(image_path) <= 300),
  thumb_path   text not null check (char_length(thumb_path) <= 300),
  width        int not null check (width between 1 and 10000),
  height       int not null check (height between 1 and 10000),
  caption      text check (caption is null or char_length(caption) <= 500),
  taken_on     date not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint memories_paths_in_couple_folder check (
    split_part(image_path, '/', 1) = couple_id::text
    and split_part(thumb_path, '/', 1) = couple_id::text
  )
);
create index if not exists memories_couple_taken_idx
  on public.memories (couple_id, taken_on desc, created_at desc);

drop trigger if exists trg_memories_sync_insert on public.memories;
create trigger trg_memories_sync_insert before insert on public.memories
  for each row execute function public.sync_before_insert();
drop trigger if exists trg_memories_sync_update on public.memories;
create trigger trg_memories_sync_update before update on public.memories
  for each row execute function public.sync_before_update();

alter table public.memories enable row level security;
drop policy if exists memories_select on public.memories;
create policy memories_select on public.memories
  for select to authenticated using (couple_id = public.current_couple_id());
drop policy if exists memories_insert on public.memories;
create policy memories_insert on public.memories
  for insert to authenticated
  with check (couple_id = public.current_couple_id()
              and public.is_linked_member(couple_id)
              and created_by = auth.uid());
drop policy if exists memories_update on public.memories;
create policy memories_update on public.memories
  for update to authenticated
  using (couple_id = public.current_couple_id())
  with check (couple_id = public.current_couple_id());
drop policy if exists memories_delete on public.memories;
create policy memories_delete on public.memories
  for delete to authenticated using (couple_id = public.current_couple_id());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('memories', 'memories', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists memories_obj_select on storage.objects;
create policy memories_obj_select on storage.objects
  for select to authenticated
  using (bucket_id = 'memories'
         and public.storage_couple_folder(name) = public.current_couple_id());
drop policy if exists memories_obj_insert on storage.objects;
create policy memories_obj_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'memories'
              and public.storage_couple_folder(name) = public.current_couple_id()
              and public.is_linked_member(public.current_couple_id()));
drop policy if exists memories_obj_update on storage.objects;
create policy memories_obj_update on storage.objects
  for update to authenticated
  using (bucket_id = 'memories'
         and public.storage_couple_folder(name) = public.current_couple_id());
drop policy if exists memories_obj_delete on storage.objects;
create policy memories_obj_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'memories'
         and public.storage_couple_folder(name) = public.current_couple_id());

-- ---------------------------------------------------------------------
-- Tokens de notificaciones push (FCM: Android nativo y Web Push)
-- ---------------------------------------------------------------------
create table if not exists public.push_tokens (
  id          uuid primary key default gen_random_uuid(),
  created_by  uuid not null references public.profiles (id) on delete cascade,
  token       text not null check (char_length(token) between 20 and 4096),
  platform    text not null check (platform in ('android', 'web')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint push_tokens_token_unique unique (token)
);
create index if not exists push_tokens_user_idx on public.push_tokens (created_by);

drop trigger if exists trg_push_tokens_updated_at on public.push_tokens;
create trigger trg_push_tokens_updated_at before update on public.push_tokens
  for each row execute function public.set_updated_at();

alter table public.push_tokens enable row level security;
drop policy if exists push_tokens_select on public.push_tokens;
create policy push_tokens_select on public.push_tokens
  for select to authenticated using (created_by = auth.uid());
revoke insert, update, delete on public.push_tokens from authenticated, anon;

-- Registra el token del dispositivo para el usuario actual. Si el mismo
-- dispositivo tenía otra cuenta, el token pasa a la cuenta actual.
create or replace function public.register_push_token(p_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  insert into public.push_tokens (created_by, token, platform)
  values (auth.uid(), p_token, p_platform)
  on conflict (token) do update
    set created_by = excluded.created_by, platform = excluded.platform, updated_at = now();
end;
$$;

create or replace function public.unregister_push_token(p_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_tokens where token = p_token and created_by = auth.uid();
$$;

revoke all on function public.register_push_token(text, text) from public, anon;
revoke all on function public.unregister_push_token(text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated;
grant execute on function public.unregister_push_token(text) to authenticated;

-- ---------------------------------------------------------------------
-- Disparo de notificaciones (base de datos → Edge Function push-dispatch)
-- ---------------------------------------------------------------------
create or replace function public.dispatch_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url
    from vault.decrypted_secrets where name = 'push_dispatch_url';
  select decrypted_secret into v_secret
    from vault.decrypted_secrets where name = 'push_dispatch_secret';
  -- Sin configurar todavía: la app funciona igual (solo sin push).
  if v_url is null or v_secret is null then
    return new;
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_secret),
    body := jsonb_build_object('type', tg_argv[0], 'record', to_jsonb(new)),
    timeout_milliseconds := 5000
  );
  return new;
end;
$$;
revoke all on function public.dispatch_push() from public, anon, authenticated;

drop trigger if exists trg_messages_push on public.messages;
create trigger trg_messages_push after insert on public.messages
  for each row execute function public.dispatch_push('message');
drop trigger if exists trg_thinking_push on public.thinking_of_you;
create trigger trg_thinking_push after insert on public.thinking_of_you
  for each row execute function public.dispatch_push('thinking');
drop trigger if exists trg_memories_push on public.memories;
create trigger trg_memories_push after insert on public.memories
  for each row execute function public.dispatch_push('memory');

-- ---------------------------------------------------------------------
-- Recordatorios de fechas importantes
-- ---------------------------------------------------------------------
create table if not exists public.reminder_log (
  date_id      uuid not null references public.important_dates (id) on delete cascade,
  occurrence   date not null,
  days_before  int not null check (days_before in (0, 1, 7)),
  sent_at      timestamptz not null default now(),
  primary key (date_id, occurrence, days_before)
);
alter table public.reminder_log enable row level security; -- sin políticas: solo servidor

-- Próxima ocurrencia (29-feb → 28-feb en años no bisiestos).
create or replace function public.next_occurrence(p_date date, p_yearly boolean, p_today date)
returns date
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_occ date;
  v_year int := extract(year from p_today)::int;
begin
  if not p_yearly then
    return p_date;
  end if;
  for i in 0..1 loop
    begin
      v_occ := make_date(v_year + i, extract(month from p_date)::int, extract(day from p_date)::int);
    exception when datetime_field_overflow then
      v_occ := make_date(v_year + i, 2, 28);
    end;
    if v_occ >= p_today then
      return v_occ;
    end if;
  end loop;
  return v_occ;
end;
$$;

-- Reserva (y devuelve) los recordatorios que tocan ahora: a las 9:00 locales
-- de cada pareja. Cada recordatorio se reserva una sola vez (reminder_log).
create or replace function public.claim_due_reminders(p_now timestamptz default now())
returns table (
  couple_id uuid,
  date_id uuid,
  title text,
  kind text,
  occurrence date,
  days_before int
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with candidates as (
    select d.couple_id, d.id as date_id, d.title, d.kind,
           public.next_occurrence(d.event_date, d.yearly, (p_now at time zone c.timezone)::date) as occ,
           (p_now at time zone c.timezone)::date as local_today,
           extract(hour from (p_now at time zone c.timezone))::int as local_hour,
           d.remind_same_day, d.remind_day_before, d.remind_week_before
      from public.important_dates d
      join public.couples c on c.id = d.couple_id
  ),
  due as (
    select cd.couple_id, cd.date_id, cd.title, cd.kind, cd.occ,
           (cd.occ - cd.local_today) as days_before
      from candidates cd
     where cd.local_hour >= 9
       and (
         ((cd.occ - cd.local_today) = 0 and cd.remind_same_day)
         or ((cd.occ - cd.local_today) = 1 and cd.remind_day_before)
         or ((cd.occ - cd.local_today) = 7 and cd.remind_week_before)
       )
  ),
  claimed as (
    insert into public.reminder_log (date_id, occurrence, days_before)
    select due.date_id, due.occ, due.days_before from due
    on conflict do nothing
    returning reminder_log.date_id, reminder_log.occurrence, reminder_log.days_before
  )
  select due.couple_id, due.date_id, due.title, due.kind, due.occ, due.days_before
    from due
    join claimed on claimed.date_id = due.date_id
                and claimed.occurrence = due.occ
                and claimed.days_before = due.days_before;
end;
$$;
revoke all on function public.claim_due_reminders(timestamptz) from public, anon, authenticated;
grant execute on function public.claim_due_reminders(timestamptz) to service_role;

-- ---------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['thinking_of_you', 'memories'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;
alter table public.memories replica identity full;

-- ---------------------------------------------------------------------
-- Tarea programada: cada hora se revisan los recordatorios pendientes
-- (la Edge Function date-reminders envía los que tocan a las 9:00 locales).
-- ---------------------------------------------------------------------
create or replace function public.call_date_reminders()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url
    from vault.decrypted_secrets where name = 'date_reminders_url';
  select decrypted_secret into v_secret
    from vault.decrypted_secrets where name = 'push_dispatch_secret';
  if v_url is null or v_secret is null then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
end;
$$;
revoke all on function public.call_date_reminders() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'aliapp-date-reminders';
    perform cron.schedule('aliapp-date-reminders', '5 * * * *', 'select public.call_date_reminders()');
  end if;
end;
$$;
