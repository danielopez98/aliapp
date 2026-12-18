import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { PersistQueryClientOptions } from '@tanstack/react-query-persist-client';
import { usePendingStore } from '@/features/chat/pendingStore';
import type { PendingMessage } from '@/features/chat/schemas';
import { reportError } from '../errors';
import { configureOutbox, loadOutbox, type OutboxOp } from '../sync/outbox';
import { kv, kvGetJson, kvSetJson } from './kv';

/**
 * Modo sin conexión: la caché de datos, la cola de cambios y los mensajes
 * pendientes del chat se guardan en el dispositivo (IndexedDB / SQLite) y se
 * restauran al abrir la app. Al reconectar, la cola se envía sola.
 */
const OUTBOX_KEY = 'outbox';
const CHAT_PENDING_KEY = 'chat-pending';
const QUERY_CACHE_KEY = 'query-cache';

/** Evento para que el chat reintente los pendientes restaurados. */
export const RETRY_PENDING_EVENT = 'aliapp:retry-pending';

/** Cambia si la forma de los datos guardados deja de ser compatible. */
const CACHE_BUSTER = 'aliapp-v1';

/* --------------------------- Caché de queries --------------------------- */

const persister = createAsyncStoragePersister({
  storage: {
    getItem: (key) => kv.get(key),
    setItem: (key, value) => kv.set(key, value),
    removeItem: (key) => kv.del(key),
  },
  key: QUERY_CACHE_KEY,
  throttleTime: 1500,
});

/** Opciones para PersistQueryClientProvider. */
export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister,
  maxAge: 1000 * 60 * 60 * 24 * 14, // 14 días
  buster: CACHE_BUSTER,
  dehydrateOptions: {
    shouldDehydrateQuery: (query) => {
      if (query.state.status !== 'success') return false;
      const root = query.queryKey[0];
      // Las URLs firmadas caducan en 1 h y el estado de push depende del dispositivo.
      return root !== 'signed-url' && root !== 'push-status';
    },
  },
};

/* ---------------------------- Cola de cambios --------------------------- */

configureOutbox({
  persistence: {
    load: async () => (await kvGetJson<OutboxOp[]>(OUTBOX_KEY)) ?? [],
    save: (ops) => kvSetJson(OUTBOX_KEY, ops),
  },
});

/* ------------------------ Mensajes pendientes chat ---------------------- */

type StoredPending = Omit<PendingMessage, 'image' | 'audio'> & {
  image:
    | (Omit<NonNullable<PendingMessage['image']>, 'blob' | 'previewUrl'> & { dataUrl: string })
    | null;
  audio?:
    | (Omit<NonNullable<PendingMessage['audio']>, 'blob' | 'previewUrl'> & { dataUrl: string })
    | null;
};

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error('FileReader'));
    };
    reader.readAsDataURL(blob);
  });
}

const dataUrlCache = new WeakMap<Blob, string>();

async function cachedDataUrl(blob: Blob): Promise<string> {
  let dataUrl = dataUrlCache.get(blob);
  if (!dataUrl) {
    dataUrl = await blobToDataUrl(blob);
    dataUrlCache.set(blob, dataUrl);
  }
  return dataUrl;
}

async function serializePending(items: PendingMessage[]): Promise<StoredPending[]> {
  return Promise.all(
    items.map(async (p) => {
      let image: StoredPending['image'] = null;
      if (p.image) {
        const { blob, width, height, mime, extension } = p.image;
        image = { width, height, mime, extension, dataUrl: await cachedDataUrl(blob) };
      }
      let audio: StoredPending['audio'] = null;
      if (p.audio) {
        const { blob, durationMs, mime, extension } = p.audio;
        audio = { durationMs, mime, extension, dataUrl: await cachedDataUrl(blob) };
      }
      return { ...p, image, audio };
    }),
  );
}

async function restorePending(): Promise<void> {
  const stored = (await kvGetJson<StoredPending[]>(CHAT_PENDING_KEY)) ?? [];
  const store = usePendingStore.getState();
  for (const p of stored) {
    if (store.items[p.id]) continue;
    let image: PendingMessage['image'] = null;
    if (p.image) {
      const { dataUrl, ...meta } = p.image;
      const blob = await (await fetch(dataUrl)).blob();
      image = { ...meta, blob, previewUrl: URL.createObjectURL(blob) };
    }
    let audio: PendingMessage['audio'] = null;
    if (p.audio) {
      const { dataUrl, ...meta } = p.audio;
      const blob = await (await fetch(dataUrl)).blob();
      audio = { ...meta, blob, previewUrl: URL.createObjectURL(blob) };
    }
    // Se muestran como "no enviado": el chat los reintenta al conectar.
    store.add({ ...p, image, audio, status: 'failed' });
  }
  if (stored.length > 0) window.dispatchEvent(new Event(RETRY_PENDING_EVENT));
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
function watchPending(): void {
  usePendingStore.subscribe((state) => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      serializePending(Object.values(state.items))
        .then((items) => kvSetJson(CHAT_PENDING_KEY, items))
        .catch((e: unknown) => {
          reportError(e, 'persist chat pending');
        });
    }, 300);
  });
}

/* ------------------------------- Arranque ------------------------------- */

let started: Promise<void> | null = null;

/** Restaura la cola y los pendientes guardados. Idempotente. */
export function startOfflinePersistence(): Promise<void> {
  started ??= (async () => {
    await loadOutbox();
    try {
      await restorePending();
    } catch (e) {
      reportError(e, 'restore chat pending');
    }
    watchPending();
  })();
  return started;
}

/** Borra todos los datos locales (al cerrar sesión). */
export async function clearOfflineData(): Promise<void> {
  try {
    await kv.clear();
  } catch (e) {
    reportError(e, 'clear offline data');
  }
}
