import { PushNotifications } from '@capacitor/push-notifications';
import { firebaseWebConfig } from '@/lib/env';
import { reportError, toAppError } from '@/lib/errors';
import { isNative } from '@/lib/platform';
import { supabase } from '@/lib/supabase';

/**
 * Notificaciones push con Firebase Cloud Messaging:
 * - Android: @capacitor/push-notifications (requiere google-services.json y
 *   VITE_FIREBASE_ANDROID_ENABLED=true en la compilación).
 * - Web/PWA: Firebase JS SDK obtiene el token sobre nuestro service worker,
 *   que es quien muestra las notificaciones (src/sw.ts).
 * El envío lo hace siempre el servidor (Edge Function push-dispatch).
 */
export type PushStatus = 'unconfigured' | 'unsupported' | 'prompt' | 'granted' | 'denied';

const TOKEN_KEY = 'aliapp-push-token';
/** Canal con aviso emergente y contenido visible en la pantalla de bloqueo. */
const ANDROID_CHANNEL = 'mensajes';
const OLD_CHANNELS = ['aliapp'];
const androidEnabled = import.meta.env.VITE_FIREBASE_ANDROID_ENABLED === 'true';

/** Esta compilación tiene Firebase configurado. */
function configured(): boolean {
  return isNative ? androidEnabled : firebaseWebConfig !== null;
}

function webSupported(): boolean {
  return (
    firebaseWebConfig !== null &&
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  );
}

export function pushAvailable(): boolean {
  return isNative ? androidEnabled : webSupported();
}

export async function getPushStatus(): Promise<PushStatus> {
  if (!configured()) return 'unconfigured';
  if (!pushAvailable()) return 'unsupported';
  if (isNative) {
    const p = await PushNotifications.checkPermissions();
    if (p.receive === 'granted') return 'granted';
    if (p.receive === 'denied') return 'denied';
    return 'prompt';
  }
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  return 'prompt';
}

async function saveToken(token: string, platform: 'android' | 'web'): Promise<void> {
  const previous = localStorage.getItem(TOKEN_KEY);
  const { error } = await supabase.rpc('register_push_token', {
    p_token: token,
    p_platform: platform,
  });
  if (error) throw toAppError(error);
  localStorage.setItem(TOKEN_KEY, token);
  if (previous && previous !== token) {
    await supabase.rpc('unregister_push_token', { p_token: previous });
  }
}

/* ------------------------------ Android ------------------------------ */

function nativeToken(): Promise<string> {
  return new Promise((resolve, reject) => {
    const handles: Promise<{ remove: () => Promise<void> }>[] = [];
    const cleanup = (): void => {
      for (const h of handles) void h.then((x) => x.remove());
    };
    handles.push(
      PushNotifications.addListener('registration', (t) => {
        cleanup();
        resolve(t.value);
      }),
      PushNotifications.addListener('registrationError', (e) => {
        cleanup();
        reject(new Error(e.error));
      }),
    );
    void PushNotifications.register().catch((e: unknown) => {
      cleanup();
      reject(e instanceof Error ? e : new Error(String(e)));
    });
  });
}

async function registerNative(): Promise<void> {
  await PushNotifications.createChannel({
    id: ANDROID_CHANNEL,
    name: 'Mensajes y avisos',
    description: 'Mensajes, "Pienso en ti", recuerdos y recordatorios',
    importance: 5,
    visibility: 1,
    vibration: true,
    lights: true,
    lightColor: '#E5507A',
  });
  for (const id of OLD_CHANNELS) {
    await PushNotifications.deleteChannel({ id }).catch(() => undefined);
  }
  await saveToken(await nativeToken(), 'android');
}

/* -------------------------------- Web -------------------------------- */

async function registerWeb(): Promise<void> {
  const config = firebaseWebConfig;
  if (!config) return;
  const [{ initializeApp, getApps }, messaging] = await Promise.all([
    import('firebase/app'),
    import('firebase/messaging'),
  ]);
  if (!(await messaging.isSupported())) return;
  const app =
    getApps()[0] ??
    initializeApp({
      apiKey: config.apiKey,
      projectId: config.projectId,
      messagingSenderId: config.messagingSenderId,
      appId: config.appId,
    });
  const registration = await navigator.serviceWorker.ready;
  // getToken devuelve el token de registro que usa la API HTTP v1 de FCM (message.token).
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  const token = await messaging.getToken(messaging.getMessaging(app), {
    vapidKey: config.vapidKey,
    serviceWorkerRegistration: registration,
  });
  if (token) await saveToken(token, 'web');
}

/* ------------------------------ Público ------------------------------ */

/** Pide permiso (debe llamarse tras un gesto del usuario) y registra el dispositivo. */
export async function enablePush(): Promise<PushStatus> {
  if (!configured()) return 'unconfigured';
  if (!pushAvailable()) return 'unsupported';
  if (isNative) {
    const p = await PushNotifications.requestPermissions();
    if (p.receive !== 'granted') return p.receive === 'denied' ? 'denied' : 'prompt';
    await registerNative();
    return 'granted';
  }
  const result = await Notification.requestPermission();
  if (result !== 'granted') return result === 'denied' ? 'denied' : 'prompt';
  await registerWeb();
  return 'granted';
}

/** Si ya hay permiso, renueva el token del dispositivo (al abrir la app). */
export async function refreshPushToken(): Promise<void> {
  try {
    if ((await getPushStatus()) !== 'granted') return;
    if (isNative) await registerNative();
    else await registerWeb();
  } catch (e) {
    reportError(e, 'push refresh');
  }
}

/** Desvincula este dispositivo (al cerrar sesión) para no recibir avisos ajenos. */
export async function unregisterThisDevice(): Promise<void> {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) return;
  localStorage.removeItem(TOKEN_KEY);
  const { error } = await supabase.rpc('unregister_push_token', { p_token: token });
  if (error) reportError(error, 'push unregister');
}

/**
 * Abre la pantalla indicada al tocar una notificación.
 * Devuelve una función para quitar los listeners.
 */
export function listenPushNavigation(navigate: (url: string) => void): () => void {
  const safe = (url: unknown): void => {
    if (typeof url === 'string' && url.startsWith('/')) navigate(url);
  };
  if (isNative) {
    if (!androidEnabled) return () => undefined;
    const handle = PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
      safe((action.notification.data as { url?: unknown } | undefined)?.url);
    });
    return () => {
      void handle.then((h) => h.remove());
    };
  }
  if (!('serviceWorker' in navigator)) return () => undefined;
  const onMessage = (event: MessageEvent<unknown>): void => {
    const data = event.data as { type?: unknown; url?: unknown } | null;
    if (data?.type === 'aliapp:navigate') safe(data.url);
  };
  navigator.serviceWorker.addEventListener('message', onMessage);
  return () => {
    navigator.serviceWorker.removeEventListener('message', onMessage);
  };
}
