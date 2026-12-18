import { z } from 'zod';

/**
 * Variables de entorno públicas del cliente, validadas al arrancar.
 * Solo claves públicas (anon/publishable, configuración web de Firebase):
 * las claves de servicio viven exclusivamente en las Edge Functions.
 */
const envSchema = z.object({
  VITE_SUPABASE_URL: z.url({ error: 'VITE_SUPABASE_URL debe ser una URL válida' }),
  VITE_SUPABASE_ANON_KEY: z.string().min(20, 'VITE_SUPABASE_ANON_KEY no está configurada'),
});

export type AppEnv = z.infer<typeof envSchema>;

export type EnvResult = { ok: true; env: AppEnv } | { ok: false; issues: string[] };

export function readEnv(): EnvResult {
  const parsed = envSchema.safeParse({
    VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: import.meta.env.VITE_SUPABASE_ANON_KEY,
  });
  if (parsed.success) return { ok: true, env: parsed.data };
  return { ok: false, issues: parsed.error.issues.map((i) => i.message) };
}

export const envResult = readEnv();

/**
 * Configuración web de Firebase (opcional): sin ella la app funciona igual
 * pero sin notificaciones push en el navegador.
 */
const firebaseSchema = z.object({
  apiKey: z.string().min(10),
  projectId: z.string().min(2),
  messagingSenderId: z.string().min(2),
  appId: z.string().min(10),
  vapidKey: z.string().min(20),
});

export type FirebaseWebConfig = z.infer<typeof firebaseSchema>;

const firebaseParsed = firebaseSchema.safeParse({
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  vapidKey: import.meta.env.VITE_FIREBASE_VAPID_KEY,
});

export const firebaseWebConfig: FirebaseWebConfig | null = firebaseParsed.success
  ? firebaseParsed.data
  : null;
