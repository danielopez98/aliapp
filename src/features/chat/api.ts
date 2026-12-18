import { toAppError } from '@/lib/errors';
import { uploadToBucket } from '@/lib/storage';
import { supabase } from '@/lib/supabase';
import { MESSAGE_COLUMNS, messageSchema, type Message, type PageCursor } from './schemas';

export const PAGE_SIZE = 30;

/** Página de mensajes en orden descendente (más recientes primero). */
export async function fetchMessagesPage(
  coupleId: string,
  cursor: PageCursor | null,
): Promise<Message[]> {
  let query = supabase
    .from('messages')
    .select(MESSAGE_COLUMNS)
    .eq('couple_id', coupleId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(PAGE_SIZE);
  if (cursor) {
    // Paginación por cursor estable: (created_at, id) < (cursor).
    query = query.or(
      `created_at.lt."${cursor.created_at}",and(created_at.eq."${cursor.created_at}",id.lt.${cursor.id})`,
    );
  }
  const { data, error } = await query;
  if (error) throw toAppError(error);
  return messageSchema.array().parse(data);
}

export async function fetchMessage(id: string): Promise<Message> {
  const { data, error } = await supabase
    .from('messages')
    .select(MESSAGE_COLUMNS)
    .eq('id', id)
    .single();
  if (error) throw toAppError(error);
  return messageSchema.parse(data);
}

/**
 * Inserta el mensaje con el id generado por el cliente. Si ya existía (un
 * reintento tras un timeout que sí llegó al servidor) devuelve el existente.
 */
export async function insertMessage(input: {
  id: string;
  coupleId: string;
  createdBy: string;
  body: string | null;
  imagePath: string | null;
  imageWidth: number | null;
  imageHeight: number | null;
  audioPath?: string | null;
  audioDurationMs?: number | null;
}): Promise<Message> {
  const { data, error } = await supabase
    .from('messages')
    .insert({
      id: input.id,
      couple_id: input.coupleId,
      created_by: input.createdBy,
      body: input.body,
      image_path: input.imagePath,
      image_width: input.imageWidth,
      image_height: input.imageHeight,
      audio_path: input.audioPath ?? null,
      audio_duration_ms: input.audioDurationMs ?? null,
    })
    .select(MESSAGE_COLUMNS)
    .single();
  if (error) {
    if (error.code === '23505') return fetchMessage(input.id);
    throw toAppError(error);
  }
  return messageSchema.parse(data);
}

export async function uploadChatImage(
  coupleId: string,
  messageId: string,
  blob: Blob,
  mime: string,
  extension: string,
): Promise<string> {
  const path = `${coupleId}/${messageId}.${extension}`;
  await uploadToBucket('chat-images', path, blob, mime, { upsert: true });
  return path;
}

export async function uploadChatAudio(
  coupleId: string,
  messageId: string,
  blob: Blob,
  mime: string,
  extension: string,
): Promise<string> {
  const path = `${coupleId}/${messageId}.${extension}`;
  await uploadToBucket('chat-audio', path, blob, mime, { upsert: true });
  return path;
}

export async function markMessagesDelivered(): Promise<number> {
  const res = await supabase.rpc('mark_messages_delivered');
  if (res.error) throw toAppError(res.error);
  return Number(res.data);
}

export async function markMessagesRead(): Promise<number> {
  const res = await supabase.rpc('mark_messages_read');
  if (res.error) throw toAppError(res.error);
  return Number(res.data);
}

export async function fetchUnreadCount(coupleId: string, userId: string): Promise<number> {
  const { count, error } = await supabase
    .from('messages')
    .select('id', { count: 'exact', head: true })
    .eq('couple_id', coupleId)
    .neq('created_by', userId)
    .is('read_at', null);
  if (error) throw toAppError(error);
  return count ?? 0;
}
