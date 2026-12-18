import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';

/** Cliente con la clave de servicio (solo en el servidor: ignora RLS). */
export function adminClient(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new Error('Faltan SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Comprueba el secreto compartido con la base de datos (cabecera x-push-secret). */
export function authorized(req: Request): boolean {
  const expected = Deno.env.get('PUSH_DISPATCH_SECRET');
  const got = req.headers.get('x-push-secret');
  if (!expected || !got || expected.length !== got.length) return false;
  // Comparación en tiempo constante.
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function displayName(admin: SupabaseClient, userId: string): Promise<string> {
  const { data } = await admin
    .from('profiles')
    .select('display_name, nickname')
    .eq('id', userId)
    .maybeSingle();
  const row = data as { display_name: string; nickname: string | null } | null;
  return row?.nickname?.trim() || row?.display_name || 'Tu pareja';
}

export async function coupleMembers(admin: SupabaseClient, coupleId: string): Promise<string[]> {
  const { data, error } = await admin
    .from('couple_members')
    .select('user_id')
    .eq('couple_id', coupleId);
  if (error) throw error;
  return ((data ?? []) as { user_id: string }[]).map((r) => r.user_id);
}
