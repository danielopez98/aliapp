import {
  IonIcon,
  IonButtons,
  IonButton,
  IonContent,
  IonFooter,
  IonHeader,
  IonInfiniteScroll,
  IonInfiniteScrollContent,
  IonPage,
  IonSkeletonText,
  IonToolbar,
  useIonViewDidEnter,
  useIonViewDidLeave,
} from '@ionic/react';
import { chatbubblesOutline, videocamOutline } from 'ionicons/icons';
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Avatar } from '@/components/Avatar';
import { ImageViewer } from '@/components/ImageViewer';
import { EmptyState, ErrorState } from '@/components/StateViews';
import { useCall } from '@/features/call/CallProvider';
import { useLinkedCouple } from '@/features/couple/CoupleContext';
import { displayNameOf, useProfile } from '@/features/profile/hooks';
import { useNow } from '@/hooks/useNow';
import { dayLabel, isSameDay, lastSeenLabel } from '@/lib/dates';
import { Composer } from '../components/Composer';
import { MessageBubble, type BubbleData } from '../components/MessageBubble';
import { useMarkReadWhileVisible, useMessages, usePendingMessages, useSendMessage } from '../hooks';
import { usePresence } from '../PresenceProvider';
import { deliveryStateOf } from '../schemas';

const NEAR_BOTTOM_PX = 160;

function usePageVisible(): boolean {
  const [entered, setEntered] = useState(false);
  const [docVisible, setDocVisible] = useState(document.visibilityState === 'visible');
  useIonViewDidEnter(() => {
    setEntered(true);
  });
  useIonViewDidLeave(() => {
    setEntered(false);
  });
  useEffect(() => {
    const onChange = (): void => {
      setDocVisible(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', onChange);
    return () => {
      document.removeEventListener('visibilitychange', onChange);
    };
  }, []);
  return entered && docVisible;
}

export function ChatPage() {
  const call = useCall();
  const { userId, partnerId, couple } = useLinkedCouple();
  const coupleId = couple.id;
  const partner = useProfile(partnerId);
  const presence = usePresence();
  const now = useNow(60_000);
  const messages = useMessages(coupleId);
  const pending = usePendingMessages(coupleId);
  const { sendText, sendImage, sendAudio, retry, discard } = useSendMessage(coupleId, userId);
  const visible = usePageVisible();
  const [viewer, setViewer] = useState<{ url: string; alt: string } | null>(null);

  const contentRef = useRef<HTMLIonContentElement>(null);
  const nearBottom = useRef(true);
  const keepOffset = useRef<number | null>(null);

  const serverAsc = useMemo(
    () => (messages.data ? messages.data.pages.flat().slice().reverse() : []),
    [messages.data],
  );
  useMarkReadWhileVisible(coupleId, userId, serverAsc, visible);

  const bubbles = useMemo<BubbleData[]>(() => {
    const ids = new Set(serverAsc.map((m) => m.id));
    const fromServer = serverAsc.map<BubbleData>((m) => ({
      id: m.id,
      mine: m.created_by === userId,
      body: m.body,
      createdAt: m.created_at,
      state: deliveryStateOf(m),
      image:
        m.image_path && m.image_width && m.image_height
          ? { path: m.image_path, previewUrl: null, width: m.image_width, height: m.image_height }
          : null,
      audio:
        m.audio_path && m.audio_duration_ms
          ? { path: m.audio_path, previewUrl: null, durationMs: m.audio_duration_ms }
          : null,
    }));
    const fromPending = pending
      .filter((p) => !ids.has(p.id))
      .map<BubbleData>((p) => ({
        id: p.id,
        mine: true,
        body: p.body,
        createdAt: p.createdAt,
        state: p.status,
        image: p.image
          ? {
              path: null,
              previewUrl: p.image.previewUrl,
              width: p.image.width,
              height: p.image.height,
            }
          : null,
        audio: p.audio
          ? { path: null, previewUrl: p.audio.previewUrl, durationMs: p.audio.durationMs }
          : null,
      }));
    return [...fromServer, ...fromPending];
  }, [serverAsc, pending, userId]);

  const newestId = bubbles[bubbles.length - 1]?.id;
  const newestMine = bubbles[bubbles.length - 1]?.mine ?? false;
  const oldestId = bubbles[0]?.id;

  // Seguir el último mensaje si el usuario ya estaba abajo o si lo envió él.
  useEffect(() => {
    if (!newestId) return;
    if (nearBottom.current || newestMine) void contentRef.current?.scrollToBottom(200);
  }, [newestId, newestMine]);

  // Al cargar mensajes antiguos arriba, conservar la posición visual.
  useLayoutEffect(() => {
    const saved = keepOffset.current;
    if (saved === null) return;
    keepOffset.current = null;
    void contentRef.current?.getScrollElement().then((el) => {
      el.scrollTop = el.scrollHeight - saved;
    });
  }, [oldestId]);

  useIonViewDidEnter(() => {
    void contentRef.current?.scrollToBottom(0);
  });

  const partnerName = displayNameOf(partner.data);
  const status = presence.partnerTyping
    ? 'escribiendo…'
    : presence.partnerOnline
      ? 'en línea'
      : (() => {
          const stored = partner.data?.last_seen_at ?? null;
          const left = presence.partnerLeftAt;
          const latest = stored && left ? (stored > left ? stored : left) : (stored ?? left);
          return latest ? lastSeenLabel(latest, now) : '';
        })();

  return (
    <IonPage>
      <IonHeader translucent>
        <IonToolbar>
          <div className="chat-header" slot="start">
            <span className="chat-header__avatar">
              <Avatar
                path={partner.data?.avatar_path}
                name={partner.data?.display_name ?? ''}
                size={40}
              />
              {presence.partnerOnline && <span className="online-dot" aria-hidden="true" />}
            </span>
            <div className="chat-header__text">
              <h1 className="chat-header__name">{partnerName}</h1>
              <p
                className={`chat-header__status ${presence.partnerTyping ? 'is-typing' : ''}`}
                aria-live="polite"
              >
                {status}
              </p>
            </div>
          </div>
          <IonButtons slot="end">
            <IonButton
              aria-label={`Videollamada con ${partnerName}`}
              disabled={call.busy}
              onClick={call.startVideoCall}
            >
              <IonIcon slot="icon-only" icon={videocamOutline} />
            </IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>

      <IonContent
        ref={contentRef}
        className="chat-content"
        scrollEvents
        onIonScroll={(e) => {
          void e.target.getScrollElement().then((el) => {
            nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
          });
        }}
      >
        <IonInfiniteScroll
          position="top"
          threshold="120px"
          disabled={!messages.hasNextPage}
          onIonInfinite={(e) => {
            void contentRef.current?.getScrollElement().then((el) => {
              keepOffset.current = el.scrollHeight - el.scrollTop;
              void messages.fetchNextPage().finally(() => {
                void e.target.complete();
              });
            });
          }}
        >
          <IonInfiniteScrollContent loadingText="Cargando mensajes anteriores…" />
        </IonInfiniteScroll>

        <div className="chat-list" role="log" aria-label="Mensajes" aria-live="polite">
          {messages.isPending ? (
            <ChatSkeleton />
          ) : messages.isError ? (
            <ErrorState error={messages.error} onRetry={() => void messages.refetch()} />
          ) : bubbles.length === 0 ? (
            <EmptyState
              icon={chatbubblesOutline}
              title="Su chat está vacío"
              description={`Escríbele algo bonito a ${partnerName} 💌`}
            />
          ) : (
            bubbles.map((b, i) => {
              const prev = bubbles[i - 1];
              const newDay = !prev || !isSameDay(prev.createdAt, b.createdAt);
              return (
                <Fragment key={b.id}>
                  {newDay && (
                    <div className="day-separator" role="separator">
                      <span>{dayLabel(b.createdAt, now)}</span>
                    </div>
                  )}
                  <MessageBubble
                    data={b}
                    onRetry={retry}
                    onDiscard={discard}
                    onOpenImage={(url, alt) => {
                      setViewer({ url, alt });
                    }}
                  />
                </Fragment>
              );
            })
          )}
        </div>
      </IonContent>

      <IonFooter className="chat-footer">
        <Composer
          onSendText={sendText}
          onSendImage={sendImage}
          onSendAudio={sendAudio}
          onTyping={presence.setTyping}
        />
      </IonFooter>

      <ImageViewer
        image={viewer}
        onClose={() => {
          setViewer(null);
        }}
      />
    </IonPage>
  );
}

function ChatSkeleton() {
  return (
    <div aria-hidden="true">
      {[60, 40, 70, 35, 55].map((w, i) => (
        <div key={i} className={`bubble-row ${i % 2 ? 'bubble-row--mine' : ''}`}>
          <IonSkeletonText animated className="bubble-skeleton" style={{ width: `${w}%` }} />
        </div>
      ))}
    </div>
  );
}
