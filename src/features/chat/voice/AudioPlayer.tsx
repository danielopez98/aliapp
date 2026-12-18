import { IonIcon, IonSpinner } from '@ionic/react';
import { pause, play } from 'ionicons/icons';
import { useEffect, useRef, useState } from 'react';
import { useSignedUrl } from '@/lib/storage';
import { formatClock } from './useVoiceRecorder';

interface Props {
  path: string | null;
  previewUrl: string | null;
  durationMs: number;
}

/** Solo suena un audio a la vez (como en WhatsApp). */
let playing: HTMLAudioElement | null = null;

const SPEEDS = [1, 1.5, 2] as const;

/** Reproductor de un mensaje de voz: play/pausa, avance, tiempo y velocidad. */
export function AudioPlayer({ path, previewUrl, durationMs }: Props) {
  const signed = useSignedUrl('chat-audio', previewUrl ? null : path);
  const url = previewUrl ?? signed.data ?? null;
  const audio = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);

  useEffect(
    () => () => {
      const a = audio.current;
      if (!a) return;
      a.pause();
      if (playing === a) playing = null;
      a.removeAttribute('src');
      a.load();
    },
    [],
  );

  const ensureAudio = (): HTMLAudioElement | null => {
    if (!url) return null;
    if (audio.current && audio.current.src === url) return audio.current;
    const a = new Audio(url);
    a.preload = 'auto';
    a.playbackRate = speed;
    a.ontimeupdate = () => {
      setPositionMs(a.currentTime * 1000);
    };
    a.onplaying = () => {
      setLoading(false);
      setIsPlaying(true);
    };
    a.onpause = () => {
      setIsPlaying(false);
    };
    a.onended = () => {
      setIsPlaying(false);
      setPositionMs(0);
      if (playing === a) playing = null;
    };
    a.onerror = () => {
      setLoading(false);
      setIsPlaying(false);
    };
    audio.current = a;
    return a;
  };

  const toggle = (): void => {
    const a = ensureAudio();
    if (!a) return;
    if (!a.paused) {
      a.pause();
      return;
    }
    if (playing && playing !== a) playing.pause();
    playing = a;
    setLoading(true);
    a.play().catch(() => {
      setLoading(false);
    });
  };

  const cycleSpeed = (): void => {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length] ?? 1;
    setSpeed(next);
    if (audio.current) audio.current.playbackRate = next;
  };

  const progress = durationMs > 0 ? Math.min(1, positionMs / durationMs) : 0;
  const shown = isPlaying || positionMs > 0 ? positionMs : durationMs;

  return (
    <div className="voice">
      <button
        type="button"
        className="voice__play"
        onClick={toggle}
        disabled={!url}
        aria-label={isPlaying ? 'Pausar mensaje de voz' : 'Reproducir mensaje de voz'}
      >
        {loading && !isPlaying ? (
          <IonSpinner name="crescent" />
        ) : (
          <IonIcon icon={isPlaying ? pause : play} aria-hidden="true" />
        )}
      </button>
      <input
        type="range"
        className="voice__bar"
        min={0}
        max={1000}
        value={Math.round(progress * 1000)}
        aria-label="Avance del mensaje de voz"
        style={{ '--voice-progress': `${String(progress * 100)}%` } as React.CSSProperties}
        onChange={(e) => {
          const a = ensureAudio();
          const ms = (Number(e.target.value) / 1000) * durationMs;
          setPositionMs(ms);
          if (a) a.currentTime = ms / 1000;
        }}
      />
      <span className="voice__time">{formatClock(shown)}</span>
      <button
        type="button"
        className="voice__speed"
        onClick={cycleSpeed}
        aria-label={`Velocidad ${String(speed)}x`}
      >
        {speed}x
      </button>
    </div>
  );
}
