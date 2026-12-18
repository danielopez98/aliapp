// Envío de notificaciones con Firebase Cloud Messaging (API HTTP v1).
// La cuenta de servicio llega en el secreto FCM_SERVICE_ACCOUNT (JSON completo):
//   supabase secrets set FCM_SERVICE_ACCOUNT="$(cat service-account.json)"
import { importPKCS8, SignJWT } from 'npm:jose@5.9.6';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

export interface PushContent {
  title: string;
  body: string;
  /** Ruta de la app que se abre al tocar la notificación. */
  url: string;
  /** Agrupa notificaciones del mismo tipo (sustituye a la anterior). */
  tag: string;
}

/** Canal de Android (lo crea la app; importancia alta = aviso emergente). */
const ANDROID_CHANNEL = 'mensajes';

interface TokenRow {
  token: string;
  platform: 'android' | 'web';
}

let cachedAccount: ServiceAccount | null | undefined;
let cachedToken: { value: string; expiresAt: number } | null = null;

export function serviceAccount(): ServiceAccount | null {
  if (cachedAccount !== undefined) return cachedAccount;
  const raw = Deno.env.get('FCM_SERVICE_ACCOUNT');
  if (!raw) return (cachedAccount = null);
  try {
    const parsed = JSON.parse(raw) as ServiceAccount;
    cachedAccount = parsed.project_id && parsed.client_email && parsed.private_key ? parsed : null;
  } catch {
    cachedAccount = null;
  }
  return cachedAccount;
}

async function accessToken(account: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.expiresAt - 60 > now) return cachedToken.value;
  const key = await importPKCS8(account.private_key, 'RS256');
  const assertion = await new SignJWT({
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
  })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(account.client_email)
    .setSubject(account.client_email)
    .setAudience('https://oauth2.googleapis.com/token')
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key);
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!res.ok) throw new Error(`OAuth de Google falló (${res.status})`);
  const json = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { value: json.access_token, expiresAt: now + json.expires_in };
  return json.access_token;
}

function buildMessage(t: TokenRow, content: PushContent) {
  const data = { title: content.title, body: content.body, url: content.url, tag: content.tag };
  if (t.platform === 'android') {
    return {
      token: t.token,
      notification: { title: content.title, body: content.body },
      data,
      android: {
        priority: 'HIGH',
        ttl: '86400s',
        notification: {
          channel_id: ANDROID_CHANNEL,
          tag: content.tag,
          icon: 'ic_stat_notify',
          color: '#E5507A',
          sound: 'default',
          default_vibrate_timings: true,
          notification_priority: 'PRIORITY_MAX',
          visibility: 'PUBLIC',
        },
      },
    };
  }
  // Web: solo datos; nuestro service worker muestra la notificación.
  return {
    token: t.token,
    data,
    webpush: { headers: { Urgency: 'high', TTL: '86400' } },
  };
}

/**
 * Envía la notificación a todos los dispositivos de los usuarios indicados.
 * Borra los tokens que FCM declara inválidos. Devuelve cuántos se enviaron.
 */
export interface SendResult {
  sent: number;
  /** Motivo cuando no se envió nada (diagnóstico; sin datos sensibles). */
  reason?: 'no_account' | 'no_tokens';
  errors?: string[];
}

export async function sendToUsersDetailed(
  admin: SupabaseClient,
  userIds: string[],
  content: PushContent,
): Promise<SendResult> {
  const account = serviceAccount();
  if (!account) return { sent: 0, reason: 'no_account' };
  if (userIds.length === 0) return { sent: 0, reason: 'no_tokens' };

  const { data, error } = await admin
    .from('push_tokens')
    .select('token, platform')
    .in('created_by', userIds);
  if (error) throw error;
  const tokens = (data ?? []) as TokenRow[];
  if (tokens.length === 0) return { sent: 0, reason: 'no_tokens' };

  const bearer = await accessToken(account);
  const endpoint = `https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`;
  const invalid: string[] = [];
  const errors: string[] = [];
  let sent = 0;

  await Promise.all(
    tokens.map(async (t) => {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: buildMessage(t, content) }),
      });
      if (res.ok) {
        sent += 1;
        return;
      }
      const text = await res.text();
      errors.push(`${String(res.status)} ${text.replace(/\s+/g, ' ').slice(0, 160)}`);
      // Token caducado o de otra app: se elimina.
      if (res.status === 404 || /UNREGISTERED|INVALID_ARGUMENT|SENDER_ID_MISMATCH/.test(text)) {
        invalid.push(t.token);
      } else {
        console.error(`FCM ${res.status}: ${text.slice(0, 300)}`);
      }
    }),
  );

  if (invalid.length > 0) {
    await admin.from('push_tokens').delete().in('token', invalid);
  }
  return errors.length > 0 ? { sent, errors } : { sent };
}

/** Igual que sendToUsersDetailed, pero solo devuelve cuántos se enviaron. */
export async function sendToUsers(
  admin: SupabaseClient,
  userIds: string[],
  content: PushContent,
): Promise<number> {
  return (await sendToUsersDetailed(admin, userIds, content)).sent;
}
