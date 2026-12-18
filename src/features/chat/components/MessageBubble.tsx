import { IonButton, IonIcon, IonSkeletonText } from '@ionic/react';
import {
  alertCircleOutline,
  checkmarkDoneOutline,
  checkmarkOutline,
  timeOutline,
} from 'ionicons/icons';
import { memo } from 'react';
import { formatTime } from '@/lib/dates';
import { useSignedUrl } from '@/lib/storage';
import type { DeliveryState } from '../schemas';
import { AudioPlayer } from '../voice/AudioPlayer';

export interface BubbleData {
  id: string;
  mine: boolean;
  body: string | null;
  createdAt: string;
  state: DeliveryState;
  image: { path: string | null; previewUrl: string | null; width: number; height: number } | null;
  audio: { path: string | null; previewUrl: string | null; durationMs: number } | null;
}

interface Props {
  data: BubbleData;
  onRetry?: (id: string) => void;
  onDiscard?: (id: string) => void;
  onOpenImage: (url: string, alt: string) => void;
}

const STATE_LABEL: Record<DeliveryState, string> = {
  sending: 'Enviando',
  failed: 'No enviado',
  sent: 'Enviado',
  delivered: 'Entregado',
  read: 'Leído',
};

function StatusIcon({ state }: { state: DeliveryState }) {
  const icon =
    state === 'sending'
      ? timeOutline
      : state === 'failed'
        ? alertCircleOutline
        : state === 'sent'
          ? checkmarkOutline
          : checkmarkDoneOutline;
  return (
    <IonIcon
      icon={icon}
      className={`bubble__status bubble__status--${state}`}
      aria-label={STATE_LABEL[state]}
      role="img"
    />
  );
}

function ChatImage({
  image,
  onOpen,
}: {
  image: NonNullable<BubbleData['image']>;
  onOpen: (url: string, alt: string) => void;
}) {
  const signed = useSignedUrl('chat-images', image.previewUrl ? null : image.path);
  const url = image.previewUrl ?? signed.data ?? null;
  // Reserva el espacio con la proporción real para evitar saltos al cargar.
  const ratio = `${image.width} / ${image.height}`;

  return (
    <button
      type="button"
      className="bubble__image"
      style={{ aspectRatio: ratio }}
      disabled={!url}
      aria-label="Ver imagen completa"
      onClick={() => {
        if (url) onOpen(url, 'Imagen del chat');
      }}
    >
      {url ? (
        <img src={url} alt="Imagen enviada en el chat" loading="lazy" decoding="async" />
      ) : (
        <IonSkeletonText animated style={{ width: '100%', height: '100%', margin: 0 }} />
      )}
    </button>
  );
}

/** Burbuja de mensaje (propia o de la pareja) con hora y estado de entrega. */
export const MessageBubble = memo(function MessageBubble({
  data,
  onRetry,
  onDiscard,
  onOpenImage,
}: Props) {
  return (
    <div className={`bubble-row ${data.mine ? 'bubble-row--mine' : ''}`}>
      <div
        className={`bubble ${data.mine ? 'bubble--mine' : 'bubble--theirs'} ${
          data.state === 'failed' ? 'bubble--failed' : ''
        }`}
      >
        {data.image && <ChatImage image={data.image} onOpen={onOpenImage} />}
        {data.audio && (
          <AudioPlayer
            path={data.audio.path}
            previewUrl={data.audio.previewUrl}
            durationMs={data.audio.durationMs}
          />
        )}
        {data.body && <p className="bubble__text">{data.body}</p>}
        <span className="bubble__meta">
          <time dateTime={data.createdAt}>{formatTime(data.createdAt)}</time>
          {data.mine && <StatusIcon state={data.state} />}
        </span>
      </div>
      {data.state === 'failed' && (
        <div className="bubble-actions" role="group" aria-label="Mensaje no enviado">
          <IonButton size="small" fill="clear" onClick={() => onRetry?.(data.id)}>
            Reintentar
          </IonButton>
          <IonButton size="small" fill="clear" color="medium" onClick={() => onDiscard?.(data.id)}>
            Descartar
          </IonButton>
        </div>
      )}
    </div>
  );
});
