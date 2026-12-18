import { App as CapApp } from '@capacitor/app';
import type { RealtimeChannel } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { updateProfile } from '@/features/profile/api';
import { reportError } from '@/lib/errors';
import { isNative } from '@/lib/platform';
import { openManagedChannel } from '@/lib/realtime';

interface PresenceValue {
  /** La pareja tiene la app abierta y en primer plano. */
  partnerOnline: boolean;
  /** La pareja está escribiendo en el chat. */
  partnerTyping: boolean;
  /** Momento en que vimos a la pareja salir (complementa profiles.last_seen_at). */
  partnerLeftAt: string | null;
  /** Avisa de que el usuario está (o deja de estar) escribiendo. */
  setTyping: (typing: boolean) => void;
}

const PresenceContext = createContext<PresenceValue | null>(null);

const TYPING_TIMEOUT_MS = 4000;
const TYPING_THROTTLE_MS = 2000;
const LAST_SEEN_INTERVAL_MS = 120_000;

/**
 * Canal privado "couple:<id>" con Presence (en línea) y Broadcast
 * ("escribiendo…"). Solo los miembros de la pareja pueden unirse (RLS sobre
 * realtime.messages). También mantiene profiles.last_seen_at.
 */
export function PresenceProvider({
  coupleId,
  userId,
  partnerId,
  children,
}: {
  coupleId: string;
  userId: string;
  partnerId: string;
  children: ReactNode;
}) {
  const [partnerOnline, setPartnerOnline] = useState(false);
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [partnerLeftAt, setPartnerLeftAt] = useState<string | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const onlineRef = useRef(false);
  const visibleRef = useRef(true);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastTypingSent = useRef(0);

  // Canal de presencia y "escribiendo".
  useEffect(() => {
    const refreshOnline = (ch: RealtimeChannel): void => {
      const online = partnerId in ch.presenceState();
      if (onlineRef.current && !online) setPartnerLeftAt(new Date().toISOString());
      onlineRef.current = online;
      setPartnerOnline(online);
      if (!online) setPartnerTyping(false);
    };

    const close = openManagedChannel({
      topic: `couple:${coupleId}`,
      isPrivate: true,
      presenceKey: userId,
      setup: (ch) => {
        ch.on('presence', { event: 'sync' }, () => {
          refreshOnline(ch);
        });
        ch.on('broadcast', { event: 'typing' }, ({ payload }) => {
          const data = payload as { userId?: unknown; typing?: unknown };
          if (data.userId !== partnerId) return;
          clearTimeout(typingTimer.current);
          if (data.typing === true) {
            setPartnerTyping(true);
            // Si no llega el "dejó de escribir", se apaga solo.
            typingTimer.current = setTimeout(() => {
              setPartnerTyping(false);
            }, TYPING_TIMEOUT_MS);
          } else {
            setPartnerTyping(false);
          }
        });
      },
      onSubscribed: (ch) => {
        channelRef.current = ch;
        if (visibleRef.current) {
          void ch.track({ online_at: new Date().toISOString() });
        }
      },
      onLost: () => {
        channelRef.current = null;
        onlineRef.current = false;
        setPartnerOnline(false);
        setPartnerTyping(false);
      },
    });

    return () => {
      clearTimeout(typingTimer.current);
      channelRef.current = null;
      close();
    };
  }, [coupleId, userId, partnerId]);

  // Primer/segundo plano: anunciar o retirar presencia y guardar última conexión.
  useEffect(() => {
    const saveLastSeen = (): void => {
      updateProfile(userId, { last_seen_at: new Date().toISOString() }).catch((e: unknown) => {
        reportError(e, 'last seen');
      });
    };

    const setVisible = (visible: boolean): void => {
      visibleRef.current = visible;
      const ch = channelRef.current;
      if (visible) {
        if (ch) void ch.track({ online_at: new Date().toISOString() });
      } else {
        if (ch) void ch.untrack();
        saveLastSeen();
      }
    };

    saveLastSeen();
    const interval = setInterval(() => {
      if (visibleRef.current) saveLastSeen();
    }, LAST_SEEN_INTERVAL_MS);

    let remove: () => void;
    if (isNative) {
      const handle = CapApp.addListener('appStateChange', ({ isActive }) => {
        setVisible(isActive);
      });
      remove = () => {
        void handle.then((h) => h.remove());
      };
    } else {
      const onVisibility = (): void => {
        setVisible(document.visibilityState === 'visible');
      };
      const onHide = (): void => {
        setVisible(false);
      };
      document.addEventListener('visibilitychange', onVisibility);
      window.addEventListener('pagehide', onHide);
      remove = () => {
        document.removeEventListener('visibilitychange', onVisibility);
        window.removeEventListener('pagehide', onHide);
      };
    }

    return () => {
      clearInterval(interval);
      remove();
    };
  }, [userId]);

  const setTyping = useCallback(
    (typing: boolean): void => {
      const ch = channelRef.current;
      if (!ch) return;
      const now = Date.now();
      // "escribiendo" se reenvía como mucho cada 2 s; "dejó de escribir" siempre.
      if (typing && now - lastTypingSent.current < TYPING_THROTTLE_MS) return;
      lastTypingSent.current = typing ? now : 0;
      void ch.send({ type: 'broadcast', event: 'typing', payload: { userId, typing } });
    },
    [userId],
  );

  const value = useMemo(
    () => ({ partnerOnline, partnerTyping, partnerLeftAt, setTyping }),
    [partnerOnline, partnerTyping, partnerLeftAt, setTyping],
  );

  return <PresenceContext.Provider value={value}>{children}</PresenceContext.Provider>;
}

export function usePresence(): PresenceValue {
  const ctx = useContext(PresenceContext);
  if (!ctx) throw new Error('usePresence debe usarse dentro de PresenceProvider');
  return ctx;
}
