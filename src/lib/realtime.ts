import {
  REALTIME_SUBSCRIBE_STATES,
  type RealtimeChannel,
  type RealtimePostgresChangesPayload,
} from '@supabase/supabase-js';
import { reportError } from './errors';
import { newUuid } from './ids';
import { supabase } from './supabase';

export interface ManagedChannelOptions {
  /** Topic del canal. Para canales privados debe coincidir con la política RLS. */
  topic: string;
  /** Canal privado (Realtime Authorization): requiere políticas en realtime.messages. */
  isPrivate?: boolean;
  /** Clave de presencia (normalmente el id del usuario). */
  presenceKey?: string;
  /** Registra los listeners sobre el canal recién creado. */
  setup: (channel: RealtimeChannel) => void;
  /**
   * Se llama cada vez que el canal queda SUBSCRIBED (la primera vez y tras
   * cada reconexión): momento de resincronizar o volver a anunciar presencia.
   */
  onSubscribed?: (channel: RealtimeChannel) => void;
  /** Se llama cuando el canal se pierde (antes de reintentar). */
  onLost?: () => void;
}

/**
 * Canal de Realtime gestionado: supabase-js reintenta el socket por sí mismo;
 * aquí además se recrea el canal (con espera exponencial) si queda en
 * CHANNEL_ERROR / TIMED_OUT / CLOSED de forma inesperada.
 * Devuelve una función para cerrarlo.
 */
export function openManagedChannel(options: ManagedChannelOptions): () => void {
  let channel: RealtimeChannel | null = null;
  let disposed = false;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let attempt = 0;
  // Función (no lectura directa) porque `disposed` cambia durante los await.
  const isDisposed = (): boolean => disposed;

  const scheduleReconnect = (): void => {
    if (disposed || retryTimer) return;
    attempt += 1;
    const delay = Math.min(1000 * 2 ** Math.min(attempt, 5), 30_000);
    retryTimer = setTimeout(() => {
      retryTimer = undefined;
      const old = channel;
      channel = null;
      if (old) void supabase.removeChannel(old);
      void connect();
    }, delay);
  };

  const connect = async (): Promise<void> => {
    if (disposed) return;
    if (options.isPrivate) {
      // Asegura que el socket usa el JWT actual (lo exige la autorización).
      await supabase.realtime.setAuth().catch((e: unknown) => {
        reportError(e, 'realtime setAuth');
      });
      if (isDisposed()) return;
    }
    const ch = supabase.channel(options.topic, {
      config: {
        private: options.isPrivate ?? false,
        ...(options.presenceKey ? { presence: { key: options.presenceKey } } : {}),
        broadcast: { self: false },
      },
    });
    options.setup(ch);
    channel = ch;
    ch.subscribe((status, err) => {
      // Ignora eventos de canales ya reemplazados o cerrados por nosotros.
      if (disposed || channel !== ch) return;
      if (status === REALTIME_SUBSCRIBE_STATES.SUBSCRIBED) {
        attempt = 0;
        options.onSubscribed?.(ch);
        return;
      }
      if (err) reportError(err, `realtime ${options.topic}`);
      options.onLost?.();
      scheduleReconnect();
    });
  };

  void connect();

  return () => {
    disposed = true;
    if (retryTimer) clearTimeout(retryTimer);
    if (channel) void supabase.removeChannel(channel);
    channel = null;
  };
}

export type RowPayload = RealtimePostgresChangesPayload<Record<string, unknown>>;

export interface PostgresSubscription {
  table: string;
  /** Filtro de Realtime, p. ej. `couple_id=eq.<uuid>`. */
  filter?: string;
  event?: '*' | 'INSERT' | 'UPDATE' | 'DELETE';
  onChange: (payload: RowPayload) => void;
}

export interface PostgresChannelOptions {
  /** Prefijo del nombre del canal (se le añade un sufijo único). */
  name: string;
  subscriptions: PostgresSubscription[];
  /** Resincronización tras (re)suscribirse para recuperar cambios perdidos. */
  onResync?: () => void;
}

/** Canal de postgres_changes (respeta el RLS de cada tabla) con reconexión. */
export function openPostgresChannel(options: PostgresChannelOptions): () => void {
  return openManagedChannel({
    topic: `${options.name}:${newUuid()}`,
    setup: (ch) => {
      for (const sub of options.subscriptions) {
        ch.on(
          'postgres_changes',
          {
            event: sub.event ?? '*',
            schema: 'public',
            table: sub.table,
            ...(sub.filter ? { filter: sub.filter } : {}),
          },
          (payload: RowPayload) => {
            sub.onChange(payload);
          },
        );
      }
    },
    onSubscribed: () => {
      options.onResync?.();
    },
  });
}
