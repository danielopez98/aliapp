import { IonButton, IonIcon, IonSpinner, IonTextarea } from '@ionic/react';
import { chevronBack, imageOutline, send } from 'ionicons/icons';
import { useRef, useState } from 'react';
import { errorMessage } from '@/lib/errors';
import { notify } from '@/stores/uiStore';
import { composerSchema, MAX_MESSAGE_LENGTH } from '../schemas';
import { MicHoldButton } from '../voice/MicHoldButton';
import { CANCEL_DRAG_PX, formatClock, useVoiceRecorder } from '../voice/useVoiceRecorder';

interface Props {
  onSendText: (text: string) => void;
  onSendImage: (file: File, caption: string | null) => Promise<void>;
  onSendAudio: (blob: Blob, durationMs: number, mime: string, extension: string) => void;
  onTyping: (typing: boolean) => void;
}

/** Barra de escritura: texto multilínea, adjuntar imagen y enviar. */
export function Composer({ onSendText, onSendImage, onSendAudio, onTyping }: Props) {
  const [text, setText] = useState('');
  const [preparing, setPreparing] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const voice = useVoiceRecorder((clip) => {
    onSendAudio(clip.blob, clip.durationMs, clip.mime, clip.extension);
  });
  const recording = voice.state !== 'idle';
  const [drag, setDrag] = useState(0);

  const stopTyping = (): void => {
    clearTimeout(idleTimer.current);
    onTyping(false);
  };

  const submit = (): void => {
    const parsed = composerSchema.safeParse(text);
    if (!parsed.success) {
      notify(parsed.error.issues[0]?.message ?? 'Mensaje no válido');
      return;
    }
    if (!parsed.data) return;
    onSendText(parsed.data);
    setText('');
    stopTyping();
  };

  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          const caption = text.trim() || null;
          setPreparing(true);
          onSendImage(file, caption)
            .then(() => {
              if (caption) setText('');
              stopTyping();
            })
            .catch((err: unknown) => {
              notify(errorMessage(err));
            })
            .finally(() => {
              setPreparing(false);
            });
        }}
      />
      {recording ? (
        <div className="voice-recording" role="status" aria-live="polite">
          <span className="voice-recording__dot" aria-hidden="true" />
          <span className="voice-recording__time">{formatClock(voice.elapsedMs)}</span>
          <span
            className="voice-recording__label"
            style={{
              transform: `translateX(${String(drag)}px)`,
              opacity: 1 - Math.min(0.8, -drag / CANCEL_DRAG_PX),
            }}
          >
            {voice.state === 'starting' ? (
              'Preparando micrófono…'
            ) : (
              <>
                <IonIcon icon={chevronBack} aria-hidden="true" /> Desliza para cancelar
              </>
            )}
          </span>
        </div>
      ) : (
        <>
          <IonButton
            fill="clear"
            className="composer__attach"
            aria-label="Adjuntar imagen"
            disabled={preparing}
            onClick={() => fileRef.current?.click()}
          >
            {preparing ? (
              <IonSpinner name="crescent" />
            ) : (
              <IonIcon slot="icon-only" icon={imageOutline} />
            )}
          </IonButton>
          <IonTextarea
            className="composer__input"
            aria-label="Escribe un mensaje"
            placeholder="Escribe un mensaje…"
            autoGrow
            rows={1}
            maxlength={MAX_MESSAGE_LENGTH}
            value={text}
            autocapitalize="sentences"
            enterkeyhint="send"
            onIonInput={(e) => {
              const v = e.detail.value ?? '';
              setText(v);
              if (v.trim()) {
                onTyping(true);
                clearTimeout(idleTimer.current);
                idleTimer.current = setTimeout(() => {
                  onTyping(false);
                }, 3000);
              } else {
                stopTyping();
              }
            }}
            onIonBlur={stopTyping}
            onKeyDown={(e) => {
              // Enter envía en escritorio; Mayús+Enter hace salto de línea.
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
          />
        </>
      )}
      {!recording && (
        <IonButton
          type="submit"
          shape="round"
          className="composer__send"
          aria-label="Enviar"
          disabled={!text.trim()}
        >
          <IonIcon slot="icon-only" icon={send} />
        </IonButton>
      )}
      {/* El mismo botón durante toda la grabación: así no se pierde el dedo. */}
      <MicHoldButton voice={voice} disabled={preparing} onDrag={setDrag} />
    </form>
  );
}
