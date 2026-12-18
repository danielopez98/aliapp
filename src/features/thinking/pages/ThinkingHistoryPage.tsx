import {
  IonBackButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonPage,
  IonRefresher,
  IonRefresherContent,
  IonTitle,
  IonToolbar,
} from '@ionic/react';
import { heartOutline } from 'ionicons/icons';
import { Avatar } from '@/components/Avatar';
import { EmptyState, ErrorState, SkeletonCard } from '@/components/StateViews';
import { useLinkedCouple } from '@/features/couple/CoupleContext';
import { displayNameOf, useProfile } from '@/features/profile/hooks';
import { useNow } from '@/hooks/useNow';
import { whenLabel } from '@/lib/dates';
import { useThinkingHistory } from '../hooks';

/** Historial de "Pienso en ti" de los dos. */
export function ThinkingHistoryPage() {
  const { userId, partnerId, couple } = useLinkedCouple();
  const history = useThinkingHistory(couple.id);
  const me = useProfile(userId);
  const partner = useProfile(partnerId);
  const now = useNow(60_000);
  const rows = history.data ?? [];
  const sent = rows.filter((r) => r.created_by === userId).length;

  return (
    <IonPage>
      <IonHeader translucent>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton defaultHref="/home" text="" />
          </IonButtons>
          <IonTitle>Pienso en ti</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent fullscreen className="ion-padding">
        <IonRefresher
          slot="fixed"
          onIonRefresh={(e) => {
            void history.refetch().finally(() => {
              e.detail.complete();
            });
          }}
        >
          <IonRefresherContent />
        </IonRefresher>
        <div className="narrow">
          {history.isError ? (
            <ErrorState error={history.error} onRetry={() => void history.refetch()} />
          ) : history.isPending ? (
            <SkeletonCard lines={4} />
          ) : rows.length === 0 ? (
            <EmptyState
              icon={heartOutline}
              title="Aún no hay ninguno"
              description="Pulsa «Pienso en ti» en Inicio y tu pareja lo recibirá al instante."
            />
          ) : (
            <>
              <p className="card__text">
                Últimos {rows.length}: {sent} tuyos y {rows.length - sent} de{' '}
                {displayNameOf(partner.data)}.
              </p>
              <section className="card">
                <ul className="thinking-history">
                  {rows.map((r) => {
                    const mine = r.created_by === userId;
                    const profile = mine ? me.data : partner.data;
                    return (
                      <li key={r.id}>
                        <Avatar
                          path={profile?.avatar_path ?? null}
                          name={profile?.display_name ?? ''}
                          size={32}
                        />
                        <span>
                          {mine
                            ? `Pensaste en ${displayNameOf(partner.data)}`
                            : `${displayNameOf(partner.data)} pensó en ti`}{' '}
                          <span aria-hidden="true">💗</span>
                        </span>
                        <time className="thinking-history__time" dateTime={r.created_at}>
                          {whenLabel(r.created_at, now)}
                        </time>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </>
          )}
        </div>
      </IonContent>
    </IonPage>
  );
}
