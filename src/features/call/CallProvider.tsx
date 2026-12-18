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
import { createPortal } from 'react-dom';
import { App as CapApp } from '@capacitor/app';
import { useLinkedCouple } from '@/features/couple/CoupleContext';
import { displayNameOf, useProfile } from '@/features/profile/hooks';
import { AppError, errorMessage, reportError } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { isNative } from '@/lib/platform';
import { openPostgresChannel } from '@/lib/realtime';
import { notify } from '@/stores/uiStore';
import {
  answerCall,
  callSchema,
  endCall,
  fetchIceServers,
  fetchRingingCall,
  RING_TIMEOUT_MS,
  startCall,
  type CallRow,
} from './api';
import { CallScreen } from './CallScreen';
import { pip } from './pip';
import { startRingtone } from './ringtone';
import { CallSession, type LinkState } from './session';

export type CallPhase = 'outgoing' | 'incoming' | 'connecting' | 'connected' | 'reconnecting';

export interface CallView {
  phase: CallPhase;
  call: CallRow;
  local: MediaStream | null;
  remote: MediaStream | null;
  connectedAt: number | null;
  micOn: boolean;
  camOn: boolean;
  facing: 'user' | 'environment';
}

interface CallApi {
  startVideoCall: () => void;
  busy: boolean;
}

const CallContext = createContext<CallApi | null>(null);

export function useCall(): CallApi {
  const ctx = useContext(CallContext);
  if (!ctx) throw new Error('useCall debe usarse dentro de CallProvider');
  return ctx;
}

async function openCamera(facing: 'user' | 'environment'): Promise<MediaStream> {
  if (!window.isSecureContext || !(navigator.mediaDevices as MediaDevices | undefined)) {
    throw new AppError(
      'UNKNOWN',
      null,
      'Para videollamar usa la app de Android (el navegador lo bloquea sin https).',
    );
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
        sampleRate: 48_000,
      },
      video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 } },
    });
  } catch (e) {
    const denied = e instanceof DOMException && /NotAllowed|Security|Permission/i.test(e.name);
    throw new AppError(
      'PERMISSION',
      e,
      denied
        ? 'Aliapp necesita permiso de cámara y micrófono. Actívalos en los ajustes del teléfono.'
        : 'No se pudo abrir la cámara.',
    );
  }
}

const END_TEXT: Partial<Record<CallRow['status'], string>> = {
  declined: 'Llamada rechazada',
  missed: 'No contestó',
  cancelled: 'Llamada cancelada',
};

export function CallProvider({ children }: { children: ReactNode }) {
  const { userId, partnerId, couple } = useLinkedCouple();
  const partner = useProfile(partnerId);
  const partnerName = displayNameOf(partner.data);
  const [view, setView] = useState<CallView | null>(null);
  const viewRef = useRef<CallView | null>(null);
  const session = useRef<CallSession | null>(null);
  const ring = useRef<(() => void) | null>(null);
  const ringTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const starting = useRef(false);
  /** Llamada minimizada en un cuadrito dentro de la app. */
  const [minimized, setMinimized] = useState(false);
  /** La app está en el cuadro flotante de Android (fuera de la app). */
  const [inPip, setInPip] = useState(false);

  const update = useCallback((next: CallView | null | ((v: CallView) => CallView)): void => {
    const value =
      typeof next === 'function' ? (viewRef.current ? next(viewRef.current) : null) : next;
    viewRef.current = value;
    setView(value);
  }, []);

  const stopRing = (): void => {
    ring.current?.();
    ring.current = null;
    clearTimeout(ringTimeout.current);
  };

  /** Libera cámara, conexión y timbre. */
  const teardown = useCallback(
    (message?: string): void => {
      stopRing();
      session.current?.close();
      session.current = null;
      viewRef.current?.local?.getTracks().forEach((t) => {
        t.stop();
      });
      if (viewRef.current) haptics.tap();
      update(null);
      setMinimized(false);
      if (message) notify(message, 'medium');
    },
    [update],
  );

  const hangup = useCallback((): void => {
    const v = viewRef.current;
    if (!v) return;
    session.current?.hangup();
    void endCall(v.call.id).catch((e: unknown) => {
      reportError(e, 'end call');
    });
    teardown(v.connectedAt ? 'Llamada finalizada' : undefined);
  }, [teardown]);

  const openSession = useCallback(
    async (call: CallRow, role: 'caller' | 'callee', local: MediaStream): Promise<void> => {
      const iceServers = await fetchIceServers();
      if (viewRef.current?.call.id !== call.id) return;
      const s = new CallSession({
        coupleId: couple.id,
        callId: call.id,
        role,
        iceServers,
        local,
        onRemoteStream: (remote) => {
          update((v) => ({ ...v, remote }));
        },
        onLinkState: (state: LinkState) => {
          if (state === 'failed') {
            const v = viewRef.current;
            if (v) void endCall(v.call.id).catch(() => undefined);
            teardown('Se perdió la conexión');
            return;
          }
          update((v) => ({
            ...v,
            phase:
              state === 'connected'
                ? 'connected'
                : state === 'reconnecting'
                  ? 'reconnecting'
                  : 'connecting',
            connectedAt: state === 'connected' ? (v.connectedAt ?? Date.now()) : v.connectedAt,
          }));
          if (state === 'connected') haptics.success();
        },
        onRemoteHangup: () => {
          teardown('Llamada finalizada');
        },
      });
      session.current = s;
      await s.open();
      if (role === 'callee') s.announceReady();
    },
    [couple.id, teardown, update],
  );

  const startVideoCall = useCallback((): void => {
    if (viewRef.current || starting.current) return;
    starting.current = true;
    void (async () => {
      let local: MediaStream | null = null;
      try {
        local = await openCamera('user');
        const call = await startCall();
        update({
          phase: 'outgoing',
          call,
          local,
          remote: null,
          connectedAt: null,
          micOn: true,
          camOn: true,
          facing: 'user',
        });
        ring.current = startRingtone('outgoing');
        ringTimeout.current = setTimeout(() => {
          const v = viewRef.current;
          if (v?.phase === 'outgoing') {
            void endCall(v.call.id, true).catch(() => undefined);
            teardown('No contestó');
          }
        }, RING_TIMEOUT_MS);
        await openSession(call, 'caller', local);
      } catch (e) {
        local?.getTracks().forEach((t) => {
          t.stop();
        });
        const v = viewRef.current;
        if (v) void endCall(v.call.id).catch(() => undefined);
        teardown();
        notify(errorMessage(e));
      } finally {
        starting.current = false;
      }
    })();
  }, [openSession, teardown, update]);

  const accept = useCallback((): void => {
    const v = viewRef.current;
    if (v?.phase !== 'incoming') return;
    stopRing();
    update((cur) => ({ ...cur, phase: 'connecting' }));
    void (async () => {
      try {
        const local = await openCamera('user');
        if (viewRef.current?.call.id !== v.call.id) {
          local.getTracks().forEach((t) => {
            t.stop();
          });
          return;
        }
        update((cur) => ({ ...cur, local }));
        await answerCall(v.call.id, true);
        await openSession(v.call, 'callee', local);
      } catch (e) {
        void answerCall(v.call.id, false).catch(() => undefined);
        teardown();
        notify(errorMessage(e));
      }
    })();
  }, [openSession, teardown, update]);

  const decline = useCallback((): void => {
    const v = viewRef.current;
    if (!v) return;
    void answerCall(v.call.id, false).catch(() => undefined);
    teardown();
  }, [teardown]);

  /** Muestra una llamada entrante (desde Realtime o al abrir la app por el aviso). */
  const showIncoming = useCallback(
    (call: CallRow): void => {
      if (call.created_by === userId || call.status !== 'ringing') return;
      if (Date.now() - new Date(call.created_at).getTime() > RING_TIMEOUT_MS) return;
      if (viewRef.current) {
        if (viewRef.current.call.id !== call.id)
          void answerCall(call.id, false).catch(() => undefined);
        return;
      }
      update({
        phase: 'incoming',
        call,
        local: null,
        remote: null,
        connectedAt: null,
        micOn: true,
        camOn: true,
        facing: 'user',
      });
      ring.current = startRingtone('incoming');
      ringTimeout.current = setTimeout(() => {
        if (viewRef.current?.phase === 'incoming') teardown(`Llamada perdida de ${partnerName}`);
      }, RING_TIMEOUT_MS);
    },
    [partnerName, teardown, update, userId],
  );

  // Cambios de estado de las llamadas en tiempo real.
  useEffect(() => {
    const check = (): void => {
      void fetchRingingCall(couple.id, userId)
        .then((c) => {
          if (c) showIncoming(c);
        })
        .catch((e: unknown) => {
          reportError(e, 'ringing call');
        });
    };
    const close = openPostgresChannel({
      name: `calls:${couple.id}`,
      subscriptions: [
        {
          table: 'calls',
          filter: `couple_id=eq.${couple.id}`,
          onChange: (payload) => {
            const parsed = callSchema.safeParse(payload.new);
            if (!parsed.success) return;
            const row = parsed.data;
            if (payload.eventType === 'INSERT') {
              showIncoming(row);
              return;
            }
            const v = viewRef.current;
            if (v?.call.id !== row.id) return;
            if (row.status === 'accepted' && v.phase === 'outgoing') {
              stopRing();
              update((cur) => ({ ...cur, call: row, phase: 'connecting' }));
            } else if (['declined', 'missed', 'cancelled', 'ended'].includes(row.status)) {
              if (v.phase === 'incoming' && row.status === 'cancelled') {
                teardown(`Llamada perdida de ${partnerName}`);
              } else {
                teardown(v.connectedAt ? 'Llamada finalizada' : END_TEXT[row.status]);
              }
            }
          },
        },
      ],
      onResync: check,
    });
    // Al volver a la app (p. ej. tocando el aviso) revisa si hay una llamada sonando.
    let resume: { remove: () => Promise<void> } | null = null;
    if (isNative) {
      void CapApp.addListener('resume', check).then((h) => {
        resume = h;
      });
    }
    return () => {
      close();
      void resume?.remove();
    };
  }, [couple.id, partnerName, showIncoming, teardown, update, userId]);

  // Cuelga si se cierra la pantalla.
  useEffect(
    () => () => {
      const v = viewRef.current;
      if (v) {
        session.current?.hangup();
        void endCall(v.call.id).catch(() => undefined);
      }
      session.current?.close();
      ring.current?.();
      v?.local?.getTracks().forEach((t) => {
        t.stop();
      });
    },
    [],
  );

  // Android: con una llamada en curso, al salir de la app queda en cuadro flotante.
  const callActive = view !== null && view.phase !== 'incoming';
  useEffect(() => {
    pip.setActive(callActive);
  }, [callActive]);
  useEffect(() => {
    const offChange = pip.onChange(setInPip);
    const offClosed = pip.onClosed(() => {
      // Cerró la ventanita: se cuelga (como al tocar Colgar).
      if (viewRef.current) hangup();
    });
    return () => {
      offChange();
      offClosed();
    };
  }, [hangup]);

  // Botón "atrás" de Android con la llamada en pantalla completa: la minimiza.
  useEffect(() => {
    if (!view || minimized || view.phase === 'incoming') return;
    const onBack = (ev: Event): void => {
      (ev as CustomEvent<{ register: (p: number, fn: () => void) => void }>).detail.register(
        150,
        () => {
          setMinimized(true);
        },
      );
    };
    document.addEventListener('ionBackButton', onBack);
    return () => {
      document.removeEventListener('ionBackButton', onBack);
    };
  }, [view, minimized]);

  const toggleMic = useCallback((): void => {
    update((v) => {
      const on = !v.micOn;
      v.local?.getAudioTracks().forEach((t) => {
        t.enabled = on;
      });
      return { ...v, micOn: on };
    });
  }, [update]);

  const toggleCam = useCallback((): void => {
    update((v) => {
      const on = !v.camOn;
      v.local?.getVideoTracks().forEach((t) => {
        t.enabled = on;
      });
      return { ...v, camOn: on };
    });
  }, [update]);

  const flipCamera = useCallback((): void => {
    const v = viewRef.current;
    if (!v?.local) return;
    const facing = v.facing === 'user' ? 'environment' : 'user';
    void navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 } },
      })
      .then(async (cam) => {
        const track = cam.getVideoTracks()[0];
        const cur = viewRef.current;
        if (!track || !cur?.local) {
          cam.getTracks().forEach((t) => {
            t.stop();
          });
          return;
        }
        track.enabled = cur.camOn;
        await session.current?.replaceVideoTrack(track);
        const old = cur.local.getVideoTracks();
        old.forEach((t) => {
          t.stop();
          cur.local?.removeTrack(t);
        });
        const local = new MediaStream([...cur.local.getAudioTracks(), track]);
        update((x) => ({ ...x, local, facing }));
      })
      .catch(() => {
        notify('No se pudo cambiar de cámara');
      });
  }, [update]);

  const api = useMemo<CallApi>(
    () => ({ startVideoCall, busy: view !== null }),
    [startVideoCall, view],
  );

  return (
    <CallContext.Provider value={api}>
      {children}
      {view &&
        createPortal(
          <CallScreen
            view={view}
            minimized={minimized && view.phase !== 'incoming'}
            inPip={inPip}
            onMinimize={() => {
              setMinimized(true);
            }}
            onExpand={() => {
              setMinimized(false);
            }}
            partnerName={partnerName}
            partnerAvatar={partner.data?.avatar_path ?? null}
            onAccept={accept}
            onDecline={decline}
            onHangup={hangup}
            onToggleMic={toggleMic}
            onToggleCam={toggleCam}
            onFlip={flipCamera}
          />,
          document.body,
        )}
    </CallContext.Provider>
  );
}
