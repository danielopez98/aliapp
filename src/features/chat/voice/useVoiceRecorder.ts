import { useCallback, useEffect, useRef, useState } from 'react';
import { AppError } from '@/lib/errors';
import { haptics } from '@/lib/haptics';

/** Formatos en orden de preferencia (Android/Chrome graban webm con Opus). */
const FORMATS = [
  { mime: 'audio/webm;codecs=opus', base: 'audio/webm', extension: 'webm' },
  { mime: 'audio/webm', base: 'audio/webm', extension: 'webm' },
  { mime: 'audio/ogg;codecs=opus', base: 'audio/ogg', extension: 'ogg' },
  { mime: 'audio/mp4', base: 'audio/mp4', extension: 'm4a' },
] as const;

/** Máximo de un mensaje de voz: al llegar, se envía solo. */
export const MAX_VOICE_MS = 5 * 60_000;
/** Distancia (px) hacia la izquierda que cancela la grabación. */
export const CANCEL_DRAG_PX = 110;
/** Más corto que esto se descarta (un toque accidental). */
const MIN_VOICE_MS = 700;

export type RecorderState = 'idle' | 'starting' | 'recording';

export interface VoiceClip {
  blob: Blob;
  durationMs: number;
  mime: string;
  extension: string;
}

/** El navegador expone el micrófono (los tipos lo dan por hecho, pero en http no existe). */
function hasMic(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'mediaDevices' in navigator &&
    typeof (navigator.mediaDevices as Partial<MediaDevices> | undefined)?.getUserMedia ===
      'function'
  );
}

function pickFormat(): (typeof FORMATS)[number] | null {
  if (typeof MediaRecorder === 'undefined') return null;
  return FORMATS.find((f) => MediaRecorder.isTypeSupported(f.mime)) ?? null;
}

export function voiceSupported(): boolean {
  return hasMic() && pickFormat() !== null;
}

/**
 * Graba un mensaje de voz con el micrófono (MediaRecorder).
 * `stop(true)` termina y entrega el audio; `stop(false)` lo descarta.
 */
export function useVoiceRecorder(onClip: (clip: VoiceClip) => void) {
  const [state, setState] = useState<RecorderState>('idle');
  const [elapsedMs, setElapsedMs] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const startedAt = useRef(0);
  const keep = useRef(false);
  /** Se soltó el botón antes de que el micrófono estuviera listo. */
  const aborted = useRef(false);
  const wasAborted = (): boolean => aborted.current;
  const ticker = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const onClipRef = useRef(onClip);
  useEffect(() => {
    onClipRef.current = onClip;
  }, [onClip]);

  const release = useCallback((): void => {
    clearInterval(ticker.current);
    ticker.current = undefined;
    stream.current?.getTracks().forEach((t) => {
      t.stop();
    });
    stream.current = null;
    recorder.current = null;
  }, []);

  const stop = useCallback(
    (send: boolean): void => {
      const rec = recorder.current;
      if (!rec) {
        aborted.current = true;
        release();
        setState('idle');
        return;
      }
      keep.current = send;
      if (rec.state !== 'inactive') rec.stop();
    },
    [release],
  );

  const start = useCallback(async (): Promise<void> => {
    if (recorder.current) return;
    const format = pickFormat();
    if (!format || !hasMic()) {
      throw new AppError(
        'UNKNOWN',
        null,
        window.isSecureContext
          ? 'Este dispositivo no permite grabar audio.'
          : 'Para grabar audio usa la app de Android (el navegador lo bloquea sin https).',
      );
    }
    aborted.current = false;
    setState('starting');
    let media: MediaStream;
    try {
      media = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (e) {
      setState('idle');
      const denied = e instanceof DOMException && /NotAllowed|Security|Permission/i.test(e.name);
      throw new AppError(
        'PERMISSION',
        e,
        denied
          ? 'Aliapp no tiene permiso para usar el micrófono. Actívalo en los ajustes del teléfono.'
          : 'No se pudo usar el micrófono.',
      );
    }
    // Se lee de nuevo tras el await: pudo cambiar mientras se pedía el micrófono.
    if (wasAborted()) {
      media.getTracks().forEach((t) => {
        t.stop();
      });
      setState('idle');
      return;
    }
    stream.current = media;
    chunks.current = [];
    keep.current = false;
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(media, { mimeType: format.mime, audioBitsPerSecond: 32_000 });
    } catch (e) {
      release();
      setState('idle');
      throw new AppError('UNKNOWN', e, 'No se pudo grabar el audio.');
    }
    recorder.current = rec;
    rec.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.current.push(ev.data);
    };
    rec.onstop = () => {
      const durationMs = performance.now() - startedAt.current;
      const blob = new Blob(chunks.current, { type: format.base });
      chunks.current = [];
      release();
      setState('idle');
      setElapsedMs(0);
      if (keep.current && durationMs >= MIN_VOICE_MS && blob.size > 0) {
        onClipRef.current({
          blob,
          durationMs: Math.min(durationMs, MAX_VOICE_MS),
          mime: format.base,
          extension: format.extension,
        });
      }
    };
    rec.start(250);
    startedAt.current = performance.now();
    setElapsedMs(0);
    setState('recording');
    haptics.heavy();
    ticker.current = setInterval(() => {
      const ms = performance.now() - startedAt.current;
      setElapsedMs(ms);
      if (ms >= MAX_VOICE_MS) stop(true);
    }, 200);
  }, [release, stop]);

  // Al salir del chat se descarta lo que se estuviera grabando.
  useEffect(
    () => () => {
      keep.current = false;
      if (recorder.current?.state === 'recording') recorder.current.stop();
      release();
    },
    [release],
  );

  return { state, elapsedMs, start, stop };
}

/** 65_000 → "1:05". */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${String(Math.floor(total / 60))}:${String(total % 60).padStart(2, '0')}`;
}
