import { Preferences } from '@capacitor/preferences';
import { createClient, type SupabaseClient, type SupportedStorage } from '@supabase/supabase-js';
import { envResult } from './env';
import { isNative } from './platform';

/**
 * En Android la sesión se guarda con Capacitor Preferences (SharedPreferences),
 * que sobrevive a la limpieza de caché del WebView. En web se usa localStorage.
 */
const nativeStorage: SupportedStorage = {
  async getItem(key) {
    const { value } = await Preferences.get({ key });
    return value;
  },
  async setItem(key, value) {
    await Preferences.set({ key, value });
  },
  async removeItem(key) {
    await Preferences.remove({ key });
  },
};

function buildClient(): SupabaseClient | null {
  if (!envResult.ok) return null;
  return createClient(envResult.env.VITE_SUPABASE_URL, envResult.env.VITE_SUPABASE_ANON_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: !isNative,
      storage: isNative ? nativeStorage : window.localStorage,
      storageKey: 'aliapp-auth',
    },
    realtime: {
      params: { eventsPerSecond: 20 },
      heartbeatIntervalMs: 15000,
    },
  });
}

const client = buildClient();

/**
 * Cliente único de Supabase. Solo se accede a él cuando el entorno es válido
 * (App.tsx muestra una pantalla de configuración en caso contrario).
 */
export function getSupabase(): SupabaseClient {
  if (!client) throw new Error('Supabase no está configurado (revisa el archivo .env).');
  return client;
}

export const supabase = new Proxy(Object.create(null) as object, {
  get(_target, prop: string | symbol) {
    const real = getSupabase();
    const value: unknown = Reflect.get(real, prop, real);
    return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(real) : value;
  },
}) as SupabaseClient;
