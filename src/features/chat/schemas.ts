import { z } from 'zod';

/** Fila de public.messages. */
export const messageSchema = z.object({
  id: z.uuid(),
  couple_id: z.uuid(),
  created_by: z.uuid(),
  body: z.string().nullable(),
  image_path: z.string().nullable(),
  image_width: z.number().int().nullable(),
  image_height: z.number().int().nullable(),
  // Opcionales: compatibles con mensajes en caché de versiones anteriores.
  audio_path: z.string().nullable().optional().default(null),
  audio_duration_ms: z.number().int().nullable().optional().default(null),
  delivered_at: z.string().nullable(),
  read_at: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type Message = z.infer<typeof messageSchema>;

export const MESSAGE_COLUMNS =
  'id, couple_id, created_by, body, image_path, image_width, image_height, audio_path, audio_duration_ms, delivered_at, read_at, created_at, updated_at';

export const MAX_MESSAGE_LENGTH = 4000;

export const composerSchema = z
  .string()
  .trim()
  .max(MAX_MESSAGE_LENGTH, `Máximo ${MAX_MESSAGE_LENGTH} caracteres`);

/** Cursor de paginación (mensaje más antiguo de la página anterior). */
export interface PageCursor {
  created_at: string;
  id: string;
}

/** Mensaje todavía no confirmado por el servidor (envío optimista). */
export interface PendingMessage {
  id: string;
  coupleId: string;
  createdBy: string;
  body: string | null;
  image: {
    blob: Blob;
    previewUrl: string;
    width: number;
    height: number;
    mime: string;
    extension: string;
  } | null;
  audio: {
    blob: Blob;
    previewUrl: string;
    durationMs: number;
    mime: string;
    extension: string;
  } | null;
  /** Ruta ya subida a Storage (para no repetir la subida al reintentar). */
  uploadedPath: string | null;
  status: 'sending' | 'failed';
  createdAt: string;
  attempts: number;
}

/** Estado de entrega mostrado en las burbujas propias. */
export type DeliveryState = 'sending' | 'failed' | 'sent' | 'delivered' | 'read';

export function deliveryStateOf(message: Message): DeliveryState {
  if (message.read_at) return 'read';
  if (message.delivered_at) return 'delivered';
  return 'sent';
}
