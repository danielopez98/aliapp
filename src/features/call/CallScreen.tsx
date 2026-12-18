import { IonIcon } from '@ionic/react';
import {
  call as callIcon,
  chevronDown,
  cameraReverseOutline,
  mic,
  micOff,
  videocam,
  videocamOff,
} from 'ionicons/icons';
import { useEffect, useRef, useState } from 'react';
import { Avatar } from '@/components/Avatar';
import type { CallView } from './CallProvider';

interface Props {
  view: CallView;
  minimized: boolean;
  inPip: boolean;
  onMinimize: () => void;
  onExpand: () => void;
  partnerName: string;
  partnerAvatar: string | null;
  onAccept: () => void;
  onDecline: () => void;
  onHangup: () => void;
  onToggleMic: () => void;
  onToggleCam: () => void;
  onFlip: () => void;
}

function Video({
  stream,
  muted,
  className,
}: {
  stream: MediaStream | null;
  muted: boolean;
  className: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    if (stream) void el.play().catch(() => undefined);
  }, [stream]);
  return <video ref={ref} className={className} autoPlay playsInline muted={muted} />;
}

function useElapsed(since: number | null): string {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!since) return;
    const id = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      clearInterval(id);
    };
  }, [since]);
  if (!since) return '';
  const s = Math.max(0, Math.floor((now - since) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return h ? `${String(h)}:${pad(m)}:${pad(s % 60)}` : `${String(m)}:${pad(s % 60)}`;
}

/** Cuadrito flotante que se puede arrastrar; un toque vuelve a pantalla completa. */
function MiniCall({ p, status, showRemote }: { p: Props; status: string; showRemote: boolean }) {
  const W = 112;
  const H = 160;
  const clamp = (x: number, y: number) => ({
    x: Math.min(Math.max(8, x), window.innerWidth - W - 8),
    y: Math.min(Math.max(8, y), window.innerHeight - H - 8),
  });
  const [pos, setPos] = useState(() =>
    clamp(window.innerWidth - W - 8, Math.max(16, window.innerHeight * 0.12)),
  );
  const drag = useRef<{ dx: number; dy: number; sx: number; sy: number; moved: boolean } | null>(
    null,
  );
  return (
    <div
      className="call-mini"
      role="button"
      tabIndex={0}
      aria-label={`Volver a la videollamada con ${p.partnerName}`}
      style={{ transform: `translate(${String(pos.x)}px, ${String(pos.y)}px)` }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') p.onExpand();
      }}
      onPointerDown={(e) => {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // sin captura
        }
        drag.current = {
          dx: e.clientX - pos.x,
          dy: e.clientY - pos.y,
          sx: e.clientX,
          sy: e.clientY,
          moved: false,
        };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        if (Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) > 8) d.moved = true;
        if (d.moved) setPos(clamp(e.clientX - d.dx, e.clientY - d.dy));
      }}
      onPointerUp={() => {
        const d = drag.current;
        drag.current = null;
        if (!d) return;
        if (!d.moved) {
          p.onExpand();
          return;
        }
        // Se pega al borde más cercano, como en WhatsApp.
        setPos((cur) =>
          clamp(cur.x + W / 2 < window.innerWidth / 2 ? 8 : window.innerWidth - W - 8, cur.y),
        );
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
    >
      {showRemote ? (
        <Video stream={p.view.remote} muted={false} className="call-mini__video" />
      ) : (
        <>
          {p.view.remote && (
            <Video stream={p.view.remote} muted={false} className="call-screen__hidden" />
          )}
          <span className="call-mini__avatar">
            <Avatar path={p.partnerAvatar} name={p.partnerName} size={56} />
          </span>
        </>
      )}
      <span className="call-mini__status">{status}</span>
    </div>
  );
}

/** Pantalla completa de videollamada (entrante, saliente y en curso). */
export function CallScreen(p: Props) {
  const { view } = p;
  const elapsed = useElapsed(view.connectedAt);
  const hasRemoteVideo =
    view.remote?.getVideoTracks().some((t) => t.readyState === 'live') ?? false;
  const live = view.phase === 'connected' || view.phase === 'reconnecting';

  const status =
    view.phase === 'incoming'
      ? 'Videollamada entrante…'
      : view.phase === 'outgoing'
        ? 'Llamando…'
        : view.phase === 'connecting'
          ? 'Conectando…'
          : view.phase === 'reconnecting'
            ? 'Reconectando…'
            : elapsed;

  // Fuera de la app (cuadro flotante de Android): solo el video, sin botones.
  if (p.inPip) {
    return (
      <div className="call-screen is-pip" aria-label={`Videollamada con ${p.partnerName}`}>
        {live && hasRemoteVideo ? (
          <Video stream={view.remote} muted={false} className="call-screen__remote" />
        ) : (
          <div className="call-screen__top">
            {view.remote && (
              <Video stream={view.remote} muted={false} className="call-screen__hidden" />
            )}
            <Avatar path={p.partnerAvatar} name={p.partnerName} size={64} />
            <p className="call-screen__status">{status || p.partnerName}</p>
          </div>
        )}
      </div>
    );
  }

  if (p.minimized) {
    return <MiniCall p={p} status={status} showRemote={live && hasRemoteVideo} />;
  }

  return (
    <div
      className="call-screen"
      role="dialog"
      aria-modal="true"
      aria-label={`Videollamada con ${p.partnerName}`}
    >
      {live && hasRemoteVideo ? (
        <Video stream={view.remote} muted={false} className="call-screen__remote" />
      ) : (
        <>
          {/* Audio remoto aunque aún no haya imagen. */}
          {view.remote && (
            <Video stream={view.remote} muted={false} className="call-screen__hidden" />
          )}
          {view.phase === 'outgoing' && view.local ? (
            <Video stream={view.local} muted className="call-screen__remote is-mirror is-dim" />
          ) : null}
        </>
      )}

      {view.phase !== 'incoming' && (
        <button
          type="button"
          className="call-screen__minimize"
          aria-label="Minimizar videollamada"
          onClick={p.onMinimize}
        >
          <IonIcon icon={chevronDown} aria-hidden="true" />
        </button>
      )}

      <div className={`call-screen__top ${live && hasRemoteVideo ? 'is-overlay' : ''}`}>
        {!(live && hasRemoteVideo) && (
          <span className="call-screen__avatar">
            <Avatar path={p.partnerAvatar} name={p.partnerName} size={112} />
          </span>
        )}
        <h2 className="call-screen__name">{p.partnerName}</h2>
        <p className="call-screen__status" aria-live="polite">
          {status}
        </p>
      </div>

      {view.local && view.phase !== 'outgoing' && (
        <Video
          stream={view.local}
          muted
          className={`call-screen__local ${view.facing === 'user' ? 'is-mirror' : ''} ${view.camOn ? '' : 'is-off'}`}
        />
      )}

      <div className="call-screen__controls">
        {view.phase === 'incoming' ? (
          <>
            <button
              type="button"
              className="call-btn call-btn--decline"
              aria-label="Rechazar"
              onClick={p.onDecline}
            >
              <IonIcon icon={callIcon} aria-hidden="true" />
              <span>Rechazar</span>
            </button>
            <button
              type="button"
              className="call-btn call-btn--accept"
              aria-label="Contestar"
              onClick={p.onAccept}
            >
              <IonIcon icon={videocam} aria-hidden="true" />
              <span>Contestar</span>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className={`call-btn ${view.micOn ? '' : 'is-off'}`}
              aria-label={view.micOn ? 'Silenciar micrófono' : 'Activar micrófono'}
              onClick={p.onToggleMic}
            >
              <IonIcon icon={view.micOn ? mic : micOff} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`call-btn ${view.camOn ? '' : 'is-off'}`}
              aria-label={view.camOn ? 'Apagar cámara' : 'Encender cámara'}
              onClick={p.onToggleCam}
            >
              <IonIcon icon={view.camOn ? videocam : videocamOff} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="call-btn"
              aria-label="Voltear cámara"
              onClick={p.onFlip}
            >
              <IonIcon icon={cameraReverseOutline} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="call-btn call-btn--decline"
              aria-label="Colgar"
              onClick={p.onHangup}
            >
              <IonIcon icon={callIcon} aria-hidden="true" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
