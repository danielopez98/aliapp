import { RETRY_PENDING_EVENT } from '@/lib/offline/persist';
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { AppError, reportError, toAppError } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { newUuid } from '@/lib/ids';
import { compressImage } from '@/lib/image';
import { openPostgresChannel } from '@/lib/realtime';
import {
  fetchMessagesPage,
  fetchUnreadCount,
  insertMessage,
  markMessagesDelivered,
  markMessagesRead,
  PAGE_SIZE,
  uploadChatAudio,
  uploadChatImage,
} from './api';
import { usePendingStore } from './pendingStore';
import { messageSchema, type Message, type PageCursor, type PendingMessage } from './schemas';

export const chatKeys = {
  messages: (coupleId: string) => ['messages', coupleId] as const,
  unread: (coupleId: string) => ['messages', coupleId, 'unread'] as const,
};

type MessagesData = InfiniteData<Message[], PageCursor | null>;

/* ------------------------------------------------------------------ */
/* Caché: inserción/actualización de mensajes en las páginas cargadas  */
/* ------------------------------------------------------------------ */

function isNewer(a: Message, b: Message): boolean {
  return a.created_at === b.created_at ? a.id > b.id : a.created_at > b.created_at;
}

/** Inserta o reemplaza un mensaje manteniendo el orden descendente. */
export function upsertMessageInCache(qc: QueryClient, message: Message): void {
  qc.setQueryData<MessagesData>(chatKeys.messages(message.couple_id), (data) => {
    if (!data) return data;
    const exists = data.pages.some((page) => page.some((m) => m.id === message.id));
    const pages = data.pages.map((page) =>
      page.map((m) =>
        // No retroceder: ignora versiones más antiguas que la de la caché.
        m.id === message.id && m.updated_at <= message.updated_at ? message : m,
      ),
    );
    if (exists) return { ...data, pages };
    const first = pages[0] ?? [];
    const idx = first.findIndex((m) => isNewer(message, m));
    const nextFirst =
      idx === -1 ? [...first, message] : [...first.slice(0, idx), message, ...first.slice(idx)];
    return { ...data, pages: [nextFirst, ...pages.slice(1)] };
  });
}

/* ------------------------------------------------------------------ */
/* Consultas                                                            */
/* ------------------------------------------------------------------ */

/** Historial paginado (scroll infinito hacia mensajes antiguos). */
export function useMessages(coupleId: string) {
  return useInfiniteQuery({
    queryKey: chatKeys.messages(coupleId),
    queryFn: ({ pageParam }) => fetchMessagesPage(coupleId, pageParam),
    initialPageParam: null as PageCursor | null,
    getNextPageParam: (last): PageCursor | null => {
      if (last.length < PAGE_SIZE) return null;
      const oldest = last[last.length - 1];
      return oldest ? { created_at: oldest.created_at, id: oldest.id } : null;
    },
    staleTime: 60_000,
  });
}

export function useUnreadCount(coupleId: string, userId: string) {
  return useQuery({
    queryKey: chatKeys.unread(coupleId),
    queryFn: () => fetchUnreadCount(coupleId, userId),
    staleTime: 60_000,
  });
}

/* ------------------------------------------------------------------ */
/* Sincronización en tiempo real (montada a nivel de app)               */
/* ------------------------------------------------------------------ */

/**
 * Escucha los mensajes de la pareja en toda la app: actualiza la caché al
 * instante, confirma la entrega de los mensajes recibidos y mantiene el
 * contador de no leídos de la pestaña Chat.
 */
export function useChatSync(
  coupleId: string,
  userId: string,
  onIncoming?: (message: Message) => void,
): void {
  const qc = useQueryClient();
  const incomingRef = useRef(onIncoming);
  useEffect(() => {
    incomingRef.current = onIncoming;
  }, [onIncoming]);

  useEffect(() => {
    let deliverTimer: ReturnType<typeof setTimeout> | undefined;
    const confirmDelivery = (): void => {
      if (deliverTimer) return;
      deliverTimer = setTimeout(() => {
        deliverTimer = undefined;
        markMessagesDelivered().catch((e: unknown) => {
          reportError(e, 'mark delivered');
        });
      }, 250);
    };

    const close = openPostgresChannel({
      name: `messages:${coupleId}`,
      subscriptions: [
        {
          table: 'messages',
          filter: `couple_id=eq.${coupleId}`,
          onChange: (payload) => {
            if (payload.eventType === 'DELETE') return;
            const parsed = messageSchema.safeParse(payload.new);
            if (!parsed.success) {
              reportError(parsed.error, 'realtime message');
              return;
            }
            const message = parsed.data;
            upsertMessageInCache(qc, message);
            usePendingStore.getState().remove(message.id);
            if (message.created_by !== userId) {
              if (payload.eventType === 'INSERT') {
                haptics.tap();
                confirmDelivery();
                incomingRef.current?.(message);
              }
              void qc.invalidateQueries({ queryKey: chatKeys.unread(coupleId) });
            }
          },
        },
      ],
      onResync: () => {
        // Recupera lo ocurrido mientras no había conexión.
        void qc.invalidateQueries({ queryKey: chatKeys.messages(coupleId) });
        confirmDelivery();
      },
    });

    return () => {
      if (deliverTimer) clearTimeout(deliverTimer);
      close();
    };
  }, [qc, coupleId, userId]);
}

/* ------------------------------------------------------------------ */
/* Envío optimista con reintento                                       */
/* ------------------------------------------------------------------ */

async function deliverPending(qc: QueryClient, pending: PendingMessage): Promise<void> {
  const store = usePendingStore.getState();
  store.patch(pending.id, { status: 'sending', attempts: pending.attempts + 1 });
  try {
    let imagePath = pending.uploadedPath;
    if (pending.image && !imagePath) {
      imagePath = await uploadChatImage(
        pending.coupleId,
        pending.id,
        pending.image.blob,
        pending.image.mime,
        pending.image.extension,
      );
      store.patch(pending.id, { uploadedPath: imagePath });
    }
    let audioPath: string | null = null;
    if (pending.audio) {
      audioPath = pending.uploadedPath;
      if (!audioPath) {
        audioPath = await uploadChatAudio(
          pending.coupleId,
          pending.id,
          pending.audio.blob,
          pending.audio.mime,
          pending.audio.extension,
        );
        store.patch(pending.id, { uploadedPath: audioPath });
      }
      imagePath = null;
    }
    const message = await insertMessage({
      id: pending.id,
      coupleId: pending.coupleId,
      createdBy: pending.createdBy,
      body: pending.body,
      imagePath,
      imageWidth: pending.image?.width ?? null,
      imageHeight: pending.image?.height ?? null,
      audioPath,
      audioDurationMs: pending.audio ? Math.max(1, Math.round(pending.audio.durationMs)) : null,
    });
    upsertMessageInCache(qc, message);
    store.remove(pending.id);
  } catch (error) {
    reportError(error, 'send message');
    store.patch(pending.id, { status: 'failed' });
    throw toAppError(error);
  }
}

/** Mensajes pendientes de esta pareja, en orden de creación. */
export function usePendingMessages(coupleId: string): PendingMessage[] {
  const items = usePendingStore(useShallow((s) => Object.values(s.items)));
  return useMemo(
    () =>
      items
        .filter((p) => p.coupleId === coupleId)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [items, coupleId],
  );
}

type RetryTimers = Map<string, ReturnType<typeof setTimeout>>;

/**
 * Intenta enviar un pendiente. Si falla, hace un reintento automático a los
 * 3 s (si hay red); si no, espera a que vuelva la conexión o al botón.
 */
function attemptSend(qc: QueryClient, pending: PendingMessage, timers: RetryTimers): void {
  deliverPending(qc, pending).catch(() => {
    if (pending.attempts === 0 && navigator.onLine) {
      const timer = setTimeout(() => {
        timers.delete(pending.id);
        const current = usePendingStore.getState().items[pending.id];
        if (current?.status === 'failed') attemptSend(qc, current, timers);
      }, 3000);
      timers.set(pending.id, timer);
    } else {
      haptics.error();
    }
  });
}

export function useSendMessage(coupleId: string, userId: string) {
  const qc = useQueryClient();
  const retryTimers = useRef<RetryTimers>(new Map());

  const attempt = useCallback(
    (pending: PendingMessage): void => {
      attemptSend(qc, pending, retryTimers.current);
    },
    [qc],
  );

  // Reintenta los fallidos al recuperar la conexión.
  useEffect(() => {
    const timers = retryTimers.current;
    const onOnline = (): void => {
      for (const p of Object.values(usePendingStore.getState().items)) {
        if (p.coupleId === coupleId && p.status === 'failed') attempt(p);
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener(RETRY_PENDING_EVENT, onOnline);
    // Pendientes de una sesión anterior (guardados sin conexión).
    if (navigator.onLine) onOnline();
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener(RETRY_PENDING_EVENT, onOnline);
      timers.forEach((t) => {
        clearTimeout(t);
      });
      timers.clear();
    };
  }, [attempt, coupleId]);

  const sendText = useCallback(
    (text: string): void => {
      const pending: PendingMessage = {
        id: newUuid(),
        coupleId,
        createdBy: userId,
        body: text,
        image: null,
        audio: null,
        uploadedPath: null,
        status: 'sending',
        createdAt: new Date().toISOString(),
        attempts: 0,
      };
      usePendingStore.getState().add(pending);
      haptics.tap();
      attempt(pending);
    },
    [attempt, coupleId, userId],
  );

  const sendImage = useCallback(
    async (file: File, caption: string | null): Promise<void> => {
      if (!file.type.startsWith('image/')) throw new AppError('FILE_TYPE');
      const image = await compressImage(file, { maxSize: 1600, quality: 0.8 });
      const pending: PendingMessage = {
        id: newUuid(),
        coupleId,
        createdBy: userId,
        body: caption,
        image: {
          blob: image.blob,
          previewUrl: URL.createObjectURL(image.blob),
          width: image.width,
          height: image.height,
          mime: image.mime,
          extension: image.extension,
        },
        audio: null,
        uploadedPath: null,
        status: 'sending',
        createdAt: new Date().toISOString(),
        attempts: 0,
      };
      usePendingStore.getState().add(pending);
      haptics.tap();
      attempt(pending);
    },
    [attempt, coupleId, userId],
  );

  const sendAudio = useCallback(
    (blob: Blob, durationMs: number, mime: string, extension: string): void => {
      const pending: PendingMessage = {
        id: newUuid(),
        coupleId,
        createdBy: userId,
        body: null,
        image: null,
        audio: { blob, previewUrl: URL.createObjectURL(blob), durationMs, mime, extension },
        uploadedPath: null,
        status: 'sending',
        createdAt: new Date().toISOString(),
        attempts: 0,
      };
      usePendingStore.getState().add(pending);
      haptics.tap();
      attempt(pending);
    },
    [attempt, coupleId, userId],
  );

  const retry = useCallback(
    (id: string): void => {
      const p = usePendingStore.getState().items[id];
      if (p) attempt({ ...p, attempts: 1 });
    },
    [attempt],
  );

  const discard = useCallback((id: string): void => {
    usePendingStore.getState().remove(id);
  }, []);

  return { sendText, sendImage, sendAudio, retry, discard };
}

/* ------------------------------------------------------------------ */
/* Lectura                                                             */
/* ------------------------------------------------------------------ */

/**
 * Marca como leídos los mensajes de la pareja mientras el chat está visible.
 * `active` = la página está en primer plano y el documento visible.
 */
export function useMarkReadWhileVisible(
  coupleId: string,
  userId: string,
  messages: Message[] | undefined,
  active: boolean,
): void {
  const qc = useQueryClient();
  const hasUnread = useMemo(
    () => (messages ?? []).some((m) => m.created_by !== userId && m.read_at === null),
    [messages, userId],
  );

  useEffect(() => {
    if (!active || !hasUnread) return;
    const timer = setTimeout(() => {
      markMessagesRead()
        .then(() => {
          qc.setQueryData(chatKeys.unread(coupleId), 0);
        })
        .catch((e: unknown) => {
          reportError(e, 'mark read');
        });
    }, 300);
    return () => {
      clearTimeout(timer);
    };
  }, [active, hasUnread, qc, coupleId]);
}
