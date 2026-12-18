/**
 * Service worker de la PWA (vite-plugin-pwa, estrategia injectManifest):
 * - Precarga la app (funciona sin conexión) y sirve index.html en cualquier ruta.
 * - Guarda en caché las fotos de Storage (la URL firmada cambia cada hora, así
 *   que la clave de caché ignora el token).
 * - Muestra las notificaciones push de FCM y abre la pantalla correcta al tocarlas.
 */
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { ExpirationPlugin } from 'workbox-expiration';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';

declare global {
  interface WindowOrWorkerGlobalScope {
    /** Lista de archivos a precargar (la inyecta vite-plugin-pwa al compilar). */
    __WB_MANIFEST: (string | { url: string; revision: string | null })[];
  }
}

const sw = self as unknown as ServiceWorkerGlobalScope;

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')));

// Imágenes privadas (URLs firmadas): caché por ruta, sin el token.
registerRoute(
  ({ url, request }) =>
    request.destination === 'image' && url.pathname.includes('/storage/v1/object/sign/'),
  new CacheFirst({
    cacheName: 'aliapp-images',
    plugins: [
      {
        cacheKeyWillBeUsed: ({ request }) => {
          const url = new URL(request.url);
          url.search = '';
          return Promise.resolve(url.href);
        },
      },
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 400,
        maxAgeSeconds: 60 * 60 * 24 * 60,
        purgeOnQuotaError: true,
      }),
    ],
  }),
);

sw.addEventListener('message', (event) => {
  const data = event.data as { type?: string } | null;
  if (data?.type === 'SKIP_WAITING') void sw.skipWaiting();
});

/* ---------------------------- Notificaciones ---------------------------- */

interface PushData {
  title?: string;
  body?: string;
  url?: string;
  tag?: string;
}

function readPush(event: PushEvent): PushData {
  try {
    const json = event.data?.json() as { data?: PushData; notification?: PushData } | undefined;
    return { ...json?.notification, ...json?.data };
  } catch {
    return { body: event.data?.text() };
  }
}

sw.addEventListener('push', (event) => {
  const data = readPush(event);
  event.waitUntil(
    (async () => {
      // Con la app visible y enfocada, el aviso ya se ve en tiempo real dentro de ella.
      const windows = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (windows.some((w) => w.visibilityState === 'visible' && w.focused)) return;
      await sw.registration.showNotification(data.title ?? 'Aliapp', {
        body: data.body ?? '',
        icon: '/icons/icon-192.png',
        badge: '/icons/badge-96.png',
        tag: data.tag ?? 'aliapp',
        data: { url: data.url ?? '/home' },
      });
    })(),
  );
});

sw.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const raw = (event.notification.data as { url?: unknown } | null)?.url;
  const url = typeof raw === 'string' && raw.startsWith('/') ? raw : '/home';
  event.waitUntil(
    (async () => {
      const windows = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const client = windows[0];
      if (client) {
        await client.focus();
        client.postMessage({ type: 'aliapp:navigate', url });
        return;
      }
      await sw.clients.openWindow(url);
    })(),
  );
});
