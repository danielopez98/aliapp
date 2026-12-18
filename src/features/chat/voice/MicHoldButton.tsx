import { IonIcon } from '@ionic/react';
import { mic } from 'ionicons/icons';
import { useRef } from 'react';
import { errorMessage } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { notify } from '@/stores/uiStore';
import { CANCEL_DRAG_PX, type useVoiceRecorder } from './useVoiceRecorder';

/** Un toque más corto que esto no graba: solo muestra la ayuda. */
const MIN_HOLD_MS = 500;

interface Props {
  voice: ReturnType<typeof useVoiceRecorder>;
  disabled?: boolean;
  /** Desplazamiento actual del dedo (≤ 0) para animar "desliza para cancelar". */
  onDrag: (dx: number) => void;
}

/**
 * Micrófono como en WhatsApp: mantén presionado para grabar, suelta para
 * enviar, desliza a la izquierda para cancelar.
 */
export function MicHoldButton({ voice, disabled, onDrag }: Props) {
  const press = useRef<{ x: number; t: number } | null>(null);

  const finish = (send: boolean): void => {
    const p = press.current;
    press.current = null;
    onDrag(0);
    if (!p) return;
    const held = performance.now() - p.t;
    if (send && held < MIN_HOLD_MS) {
      voice.stop(false);
      notify('Mantén presionado el micrófono para grabar y suelta para enviar', 'medium');
      return;
    }
    voice.stop(send);
  };

  return (
    <button
      type="button"
      className={`mic-hold ${voice.state !== 'idle' ? 'is-recording' : ''}`}
      aria-label="Mantén presionado para grabar un mensaje de voz; suelta para enviar"
      disabled={disabled}
      onContextMenu={(e) => {
        e.preventDefault();
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Sin captura: igual funciona mientras el dedo siga sobre el botón.
        }
        press.current = { x: e.clientX, t: performance.now() };
        voice.start().catch((err: unknown) => {
          press.current = null;
          onDrag(0);
          notify(errorMessage(err));
        });
      }}
      onPointerMove={(e) => {
        const p = press.current;
        if (!p) return;
        const dx = Math.min(0, e.clientX - p.x);
        if (dx <= -CANCEL_DRAG_PX) {
          haptics.tap();
          finish(false);
          return;
        }
        onDrag(dx);
      }}
      onPointerUp={() => {
        finish(true);
      }}
      onPointerCancel={() => {
        finish(false);
      }}
    >
      <IonIcon icon={mic} aria-hidden="true" />
    </button>
  );
}
