-- Mensajes de voz en el chat.
--
-- Un mensaje puede llevar texto, imagen o audio. El audio vive en el bucket
-- privado chat-audio (ruta <couple_id>/<message_id>.<ext>) y solo lo pueden
-- leer y subir los dos miembros de la pareja.

alter table public.messages
  add column if not exists audio_path text
    check (audio_path is null or char_length(audio_path) <= 300),
  add column if not exists audio_duration_ms int
    check (audio_duration_ms is null or audio_duration_ms between 1 and 600000);

alter table public.messages drop constraint if exists messages_has_content;
alter table public.messages add constraint messages_has_content
  check (body is not null or image_path is not null or audio_path is not null);

alter table public.messages drop constraint if exists messages_audio_in_couple_folder;
alter table public.messages add constraint messages_audio_in_couple_folder
  check (audio_path is null or split_part(audio_path, '/', 1) = couple_id::text);

alter table public.messages drop constraint if exists messages_audio_has_duration;
alter table public.messages add constraint messages_audio_has_duration
  check ((audio_path is null) = (audio_duration_ms is null));

-- Storage: hasta 10 MB (≈ 10 minutos de voz), solo formatos de audio.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-audio', 'chat-audio', false, 10485760,
  array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/aac', 'audio/mpeg', 'audio/x-m4a']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists chat_audio_select on storage.objects;
create policy chat_audio_select on storage.objects
  for select to authenticated
  using (bucket_id = 'chat-audio'
         and public.storage_couple_folder(name) = public.current_couple_id());

drop policy if exists chat_audio_insert on storage.objects;
create policy chat_audio_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'chat-audio'
              and public.storage_couple_folder(name) = public.current_couple_id()
              and public.is_linked_member(public.current_couple_id()));

-- Necesario para reintentos con upsert de la misma ruta.
drop policy if exists chat_audio_update on storage.objects;
create policy chat_audio_update on storage.objects
  for update to authenticated
  using (bucket_id = 'chat-audio'
         and public.storage_couple_folder(name) = public.current_couple_id());
