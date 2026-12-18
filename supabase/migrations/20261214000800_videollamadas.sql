-- Videollamadas entre los dos miembros de la pareja.
--
-- La tabla calls guarda el estado de cada llamada (sonando, aceptada…).
-- El audio y el video van directo de teléfono a teléfono (WebRTC); el
-- intercambio inicial (oferta/respuesta/candidatos) viaja por el canal
-- privado de Realtime "call:<couple_id>". Nadie escribe la tabla directo:
-- todo pasa por RPC.

create table if not exists public.calls (
  id          uuid primary key default gen_random_uuid(),
  couple_id   uuid not null references public.couples (id) on delete cascade,
  created_by  uuid not null references auth.users (id) on delete cascade,
  kind        text not null default 'video' check (kind in ('video', 'audio')),
  status      text not null default 'ringing'
              check (status in ('ringing', 'accepted', 'declined', 'missed', 'cancelled', 'ended')),
  created_at  timestamptz not null default now(),
  answered_at timestamptz,
  ended_at    timestamptz,
  ended_by    uuid references auth.users (id) on delete set null
);

create index if not exists calls_couple_idx on public.calls (couple_id, created_at desc);

alter table public.calls enable row level security;

drop policy if exists calls_select on public.calls;
create policy calls_select on public.calls
  for select to authenticated using (public.is_couple_member(couple_id));

revoke insert, update, delete on public.calls from anon, authenticated;

-- Una llamada que nadie contesta en 60 s se da por perdida.
create or replace function public.expire_stale_calls(p_couple uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.calls
     set status = 'missed', ended_at = now()
   where couple_id = p_couple and status = 'ringing' and created_at < now() - interval '60 seconds';
  update public.calls
     set status = 'ended', ended_at = now()
   where couple_id = p_couple and status = 'accepted' and answered_at < now() - interval '6 hours';
$$;
revoke all on function public.expire_stale_calls(uuid) from public, anon, authenticated;

-- Inicia una llamada. Si ya hay una activa, falla con CALL_BUSY.
create or replace function public.start_call(p_kind text default 'video')
returns public.calls
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_couple uuid;
  v_call public.calls;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  select couple_id into v_couple from public.couple_members where user_id = v_uid;
  if v_couple is null or not public.is_linked_member(v_couple) then
    raise exception 'NOT_IN_COUPLE' using errcode = 'P0001';
  end if;
  if coalesce(p_kind, '') not in ('video', 'audio') then
    raise exception 'VALIDATION' using errcode = 'P0001';
  end if;
  perform public.expire_stale_calls(v_couple);
  if exists (
    select 1 from public.calls
    where couple_id = v_couple and status in ('ringing', 'accepted')
  ) then
    raise exception 'CALL_BUSY' using errcode = 'P0001';
  end if;
  insert into public.calls (couple_id, created_by, kind)
  values (v_couple, v_uid, p_kind)
  returning * into v_call;
  return v_call;
end;
$$;

-- La otra persona acepta o rechaza una llamada que está sonando.
create or replace function public.answer_call(p_call_id uuid, p_accept boolean)
returns public.calls
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_call public.calls;
begin
  select * into v_call from public.calls where id = p_call_id for update;
  if v_call.id is null or not public.is_couple_member(v_call.couple_id) then
    raise exception 'CALL_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_call.created_by = v_uid then
    raise exception 'PERMISSION' using errcode = 'P0001';
  end if;
  if v_call.status <> 'ringing' or v_call.created_at < now() - interval '60 seconds' then
    raise exception 'CALL_ENDED' using errcode = 'P0001';
  end if;
  update public.calls
     set status = case when p_accept then 'accepted' else 'declined' end,
         answered_at = case when p_accept then now() end,
         ended_at = case when p_accept then null else now() end,
         ended_by = case when p_accept then null else v_uid end
   where id = p_call_id
   returning * into v_call;
  return v_call;
end;
$$;

-- Cuelga. Según el estado queda como cancelada, rechazada, perdida o terminada.
create or replace function public.end_call(p_call_id uuid, p_missed boolean default false)
returns public.calls
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_call public.calls;
begin
  select * into v_call from public.calls where id = p_call_id for update;
  if v_call.id is null or not public.is_couple_member(v_call.couple_id) then
    raise exception 'CALL_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_call.status not in ('ringing', 'accepted') then
    return v_call; -- ya terminada: no es un error (los dos pueden colgar a la vez)
  end if;
  update public.calls
     set status = case
           when v_call.status = 'accepted' then 'ended'
           when v_call.created_by = v_uid and coalesce(p_missed, false) then 'missed'
           when v_call.created_by = v_uid then 'cancelled'
           else 'declined'
         end,
         ended_at = now(),
         ended_by = v_uid
   where id = p_call_id
   returning * into v_call;
  return v_call;
end;
$$;

revoke all on function public.start_call(text) from public, anon;
revoke all on function public.answer_call(uuid, boolean) from public, anon;
revoke all on function public.end_call(uuid, boolean) from public, anon;
grant execute on function public.start_call(text) to authenticated;
grant execute on function public.answer_call(uuid, boolean) to authenticated;
grant execute on function public.end_call(uuid, boolean) to authenticated;

-- Aviso push a la pareja cuando empieza a sonar.
drop trigger if exists trg_calls_push on public.calls;
create trigger trg_calls_push after insert on public.calls
  for each row execute function public.dispatch_push('call');

-- Realtime: cambios de estado al instante.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'calls'
  ) then
    alter publication supabase_realtime add table public.calls;
  end if;
end;
$$;
alter table public.calls replica identity full;

-- Canal privado de señalización "call:<couple_id>" (solo broadcast).
drop policy if exists call_channel_receive on realtime.messages;
create policy call_channel_receive on realtime.messages
  for select to authenticated
  using (
    realtime.topic() = 'call:' || public.current_couple_id()::text
    and realtime.messages.extension = 'broadcast'
  );

drop policy if exists call_channel_send on realtime.messages;
create policy call_channel_send on realtime.messages
  for insert to authenticated
  with check (
    realtime.topic() = 'call:' || public.current_couple_id()::text
    and realtime.messages.extension = 'broadcast'
  );
