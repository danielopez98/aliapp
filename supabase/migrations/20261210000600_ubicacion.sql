-- Ubicación en tiempo real de la pareja.
--
-- Una sola fila por persona con su última posición: no se guarda historial.
-- Solo la pareja vinculada la ve. Nadie escribe la tabla directamente: todo
-- pasa por RPC, que fijan el autor, la pareja y validan los valores.

create table public.locations (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  couple_id   uuid not null references public.couples (id) on delete cascade,
  sharing     boolean not null default true,
  lat         double precision,
  lng         double precision,
  accuracy    real,
  speed       real,
  heading     real,
  recorded_at timestamptz,
  updated_at  timestamptz not null default now(),
  constraint locations_coords_pair check ((lat is null) = (lng is null)),
  constraint locations_lat_range check (lat is null or lat between -90 and 90),
  constraint locations_lng_range check (lng is null or lng between -180 and 180),
  constraint locations_off_has_no_coords check (sharing or lat is null)
);

create index locations_couple_idx on public.locations (couple_id);

alter table public.locations enable row level security;

create policy "locations: la pareja vinculada la ve"
  on public.locations for select to authenticated
  using (public.is_linked_member(couple_id));

revoke insert, update, delete on public.locations from anon, authenticated;

-- Guarda la posición actual. Si compartir está apagado no guarda nada.
-- Ignora posiciones más viejas que la guardada (llegan desordenadas).
create or replace function public.update_my_location(
  p_lat double precision,
  p_lng double precision,
  p_accuracy real default null,
  p_speed real default null,
  p_heading real default null,
  p_recorded_at timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_couple uuid;
  v_at timestamptz := least(coalesce(p_recorded_at, now()), now());
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  select couple_id into v_couple from public.couple_members where user_id = v_uid;
  if v_couple is null or not public.is_linked_member(v_couple) then
    raise exception 'NOT_IN_COUPLE' using errcode = 'P0001';
  end if;
  if p_lat is null or p_lng is null
     or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'INVALID_LOCATION' using errcode = 'P0001';
  end if;

  insert into public.locations as l
    (user_id, couple_id, sharing, lat, lng, accuracy, speed, heading, recorded_at, updated_at)
  values
    (v_uid, v_couple, true, p_lat, p_lng, p_accuracy, nullif(p_speed, 'NaN'),
     nullif(p_heading, 'NaN'), v_at, now())
  on conflict (user_id) do update
    set couple_id   = excluded.couple_id,
        lat         = excluded.lat,
        lng         = excluded.lng,
        accuracy    = excluded.accuracy,
        speed       = excluded.speed,
        heading     = excluded.heading,
        recorded_at = excluded.recorded_at,
        updated_at  = now()
  where l.sharing
    and (l.recorded_at is null or excluded.recorded_at >= l.recorded_at
         or l.couple_id <> excluded.couple_id);
end;
$$;

-- Activa o pausa compartir. Al pausar se borra la última posición.
create or replace function public.set_location_sharing(p_sharing boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_couple uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  select couple_id into v_couple from public.couple_members where user_id = v_uid;
  if v_couple is null then
    raise exception 'NOT_IN_COUPLE' using errcode = 'P0001';
  end if;

  insert into public.locations as l (user_id, couple_id, sharing, updated_at)
  values (v_uid, v_couple, coalesce(p_sharing, false), now())
  on conflict (user_id) do update
    set sharing     = excluded.sharing,
        couple_id   = excluded.couple_id,
        lat         = case when excluded.sharing then l.lat end,
        lng         = case when excluded.sharing then l.lng end,
        accuracy    = case when excluded.sharing then l.accuracy end,
        speed       = case when excluded.sharing then l.speed end,
        heading     = case when excluded.sharing then l.heading end,
        recorded_at = case when excluded.sharing then l.recorded_at end,
        updated_at  = now();
end;
$$;

revoke all on function public.update_my_location(double precision, double precision, real, real, real, timestamptz) from public, anon;
revoke all on function public.set_location_sharing(boolean) from public, anon;
grant execute on function public.update_my_location(double precision, double precision, real, real, real, timestamptz) to authenticated;
grant execute on function public.set_location_sharing(boolean) to authenticated;

-- Realtime: la pareja recibe cada cambio al instante.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'locations'
  ) then
    alter publication supabase_realtime add table public.locations;
  end if;
end;
$$;
alter table public.locations replica identity full;
