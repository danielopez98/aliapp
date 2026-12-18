import { z } from 'zod';

/** Fila de public.profiles tal como llega de PostgREST. */
export const profileSchema = z.object({
  id: z.uuid(),
  display_name: z.string(),
  nickname: z.string().nullable(),
  avatar_path: z.string().nullable(),
  last_seen_at: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type Profile = z.infer<typeof profileSchema>;

export const PROFILE_COLUMNS =
  'id, display_name, nickname, avatar_path, last_seen_at, created_at, updated_at';

export const profileFormSchema = z.object({
  displayName: z.string().trim().min(1, 'Escribe tu nombre').max(60, 'Máximo 60 caracteres'),
  nickname: z.string().trim().max(40, 'Máximo 40 caracteres'),
});
export type ProfileFormInput = z.infer<typeof profileFormSchema>;
