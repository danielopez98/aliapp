-- =====================================================================
-- Aliapp · Fase 2: chat en tiempo real
-- ---------------------------------------------------------------------
-- messages (texto/imagen, entrega y lectura), message_reads (historial
-- de lecturas), bucket privado chat-images y autorización de Realtime
-- para presence/broadcast en canales privados "couple:<id>".
-- =====================================================================

create table if not exists public.messages (
  -- El id lo genera el cliente: permite envío optimista y reintentos idempotentes.
  id            uuid primary key,
  couple_id     uuid not null references public.couples (id) on delete cascade,
  created_by    uuid not null references public.profiles (id) on delete cascade,
  body          text check (body is null or char_length(body) between 1 and 4000),
  image_path    text check (image_path is null or char_length(image_path) <= 300),
  image_width   int check (image_width is null or image_width between 1 and 10000),
  image_height  int check (image_height is null or image_height between 1 and 10000),
  delivered_at  timestamptz,
  read_at       timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint messages_has_content check (body is not null or image_path is not null),
  -- La imagen debe estar en la carpeta de la propia pareja.
  constraint messages_image_in_couple_folder
    check (image_path is null or split_part(image_path, '/', 1) = couple_id::text)
);

create table if not exists public.message_reads (
  message_id  uuid not null references public.messages (id) on delete cascade,
  couple_id   uuid not null references public.couples (id) on delete cascade,
  created_by  uuid not null references public.profiles (id) on delete cascade, -- quien lee
  created_at  timestamptz not null default now(),                               -- = hora de lectura
  updated_at  timestamptz not null default now(),
  primary key (message_id, created_by)
);

-- Paginación por cursor (created_at, id) descendente.
create index if not exists messages_couple_created_idx
  on public.messages (couple_id, created_at desc, id desc);
-- Mensajes sin leer de cada pareja (contador de no leídos y marcado).
create index if not exists messages_unread_idx
  on public.messages (couple_id, created_by) where read_at is null;
create index if not exists message_reads_couple_idx on public.message_reads (couple_id);

drop trigger if exists trg_messages_updated_at on public.messages;
create trigger trg_messages_updated_at before update on public.messages
  for each row execute function public.set_updated_at();

drop trigger if exists trg_message_reads_updated_at on public.message_reads;
create trigger trg_message_reads_updated_at before update on public.message_reads
  for each row execute function public.set_updated_at();

-- En INSERT: el autor siempre es auth.uid() y las fechas las pone el servidor.
drop trigger if exists trg_messages_created_by on public.messages;
create trigger trg_messages_created_by before insert on public.messages
  for each row execute function public.set_created_by();

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.messages      enable row level security;
alter table public.message_reads enable row level security;

drop policy if exists messages_select on public.messages;
create policy messages_select on public.messages
  for select to authenticated using (couple_id = public.current_couple_id());

-- Solo se escribe si la pareja está completa (2 miembros).
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages
  for insert to authenticated
  with check (
    couple_id = public.current_couple_id()
    and public.is_linked_member(couple_id)
    and created_by = auth.uid()
    and delivered_at is null
    and read_at is null
  );

-- Sin UPDATE/DELETE directos: entrega y lectura solo vía RPC.
revoke update, delete on public.messages from authenticated, anon;

drop policy if exists message_reads_select on public.message_reads;
create policy message_reads_select on public.message_reads
  for select to authenticated using (couple_id = public.current_couple_id());
revoke insert, update, delete on public.message_reads from authenticated, anon;

-- ---------------------------------------------------------------------
-- RPC de confirmaciones
-- ---------------------------------------------------------------------

-- El dispositivo del destinatario recibió los mensajes (doble check gris).
create or replace function public.mark_messages_delivered()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.messages
     set delivered_at = now()
   where couple_id = public.current_couple_id()
     and created_by <> auth.uid()
     and delivered_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- El destinatario vio el chat (doble check de color) + historial en message_reads.
create or replace function public.mark_messages_read()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_count integer;
begin
  with updated as (
    update public.messages
       set read_at = now(),
           delivered_at = coalesce(delivered_at, now())
     where couple_id = public.current_couple_id()
       and created_by <> v_uid
       and read_at is null
    returning id, couple_id
  )
  insert into public.message_reads (message_id, couple_id, created_by)
  select id, couple_id, v_uid from updated
  on conflict do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.mark_messages_delivered() from public, anon;
revoke all on function public.mark_messages_read() from public, anon;
grant execute on function public.mark_messages_delivered() to authenticated;
grant execute on function public.mark_messages_read() to authenticated;

-- ---------------------------------------------------------------------
-- Storage: imágenes del chat (ruta: <couple_id>/<message_id>.<ext>)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-images', 'chat-images', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Devuelve el couple_id de la carpeta raíz de un objeto (o null si no es uuid).
create or replace function public.storage_couple_folder(p_name text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return split_part(p_name, '/', 1)::uuid;
exception when invalid_text_representation then
  return null;
end;
$$;

drop policy if exists chat_images_select on storage.objects;
create policy chat_images_select on storage.objects
  for select to authenticated
  using (bucket_id = 'chat-images'
         and public.storage_couple_folder(name) = public.current_couple_id());

drop policy if exists chat_images_insert on storage.objects;
create policy chat_images_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'chat-images'
              and public.storage_couple_folder(name) = public.current_couple_id()
              and public.is_linked_member(public.current_couple_id()));

-- Necesario para reintentos con upsert de la misma ruta.
drop policy if exists chat_images_update on storage.objects;
create policy chat_images_update on storage.objects
  for update to authenticated
  using (bucket_id = 'chat-images'
         and public.storage_couple_folder(name) = public.current_couple_id());

-- ---------------------------------------------------------------------
-- Realtime Authorization: canales privados "couple:<couple_id>"
-- (presence = en línea, broadcast = "escribiendo…").
-- ---------------------------------------------------------------------
drop policy if exists couple_channel_receive on realtime.messages;
create policy couple_channel_receive on realtime.messages
  for select to authenticated
  using (
    realtime.topic() = 'couple:' || public.current_couple_id()::text
    and realtime.messages.extension in ('broadcast', 'presence')
  );

drop policy if exists couple_channel_send on realtime.messages;
create policy couple_channel_send on realtime.messages
  for insert to authenticated
  with check (
    realtime.topic() = 'couple:' || public.current_couple_id()::text
    and realtime.messages.extension in ('broadcast', 'presence')
  );

-- ---------------------------------------------------------------------
-- Publicación de Realtime (postgres_changes)
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
end;
$$;
