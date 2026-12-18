import {
  IonContent,
  IonHeader,
  IonIcon,
  IonPage,
  IonRefresher,
  IonRefresherContent,
  IonTitle,
  IonToolbar,
} from '@ionic/react';
import { useQueryClient } from '@tanstack/react-query';
import { calendarOutline, chevronForward } from 'ionicons/icons';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Avatar } from '@/components/Avatar';
import { ErrorState, SkeletonCard } from '@/components/StateViews';
import { useLinkedCouple } from '@/features/couple/CoupleContext';
import { useImportantDates } from '@/features/dates/hooks';
import { countdownLabel, dateKindInfo, yearsLabel } from '@/features/dates/utils';
import { MoodPickerModal } from '@/features/moods/components/MoodPickerModal';
import { moodLabel, useSetMood, useTodayMoods } from '@/features/moods/hooks';
import { displayNameOf, useProfile } from '@/features/profile/hooks';
import { useNow } from '@/hooks/useNow';
import { daysSince, formatLongDate, greeting } from '@/lib/dates';
import { ThinkingOfYouCard } from '@/features/thinking/components/ThinkingOfYouCard';
import { LocationCard } from '@/features/location/components/LocationCard';

export function HomePage() {
  const { userId, partnerId, couple } = useLinkedCouple();
  const me = useProfile(userId);
  const partner = useProfile(partnerId);
  const qc = useQueryClient();
  const now = useNow(60_000);
  const moods = useTodayMoods(couple.id, userId, partnerId, now);
  const setMood = useSetMood(couple.id, userId);
  const dates = useImportantDates(couple.id, now);
  const [picking, setPicking] = useState(false);
  const since = couple.linked_at ?? couple.created_at;
  const next = dates.sorted?.find((d) => d.occ.daysLeft >= 0);

  return (
    <IonPage>
      <IonHeader translucent>
        <IonToolbar>
          <IonTitle>Inicio</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent fullscreen className="ion-padding">
        <IonRefresher
          slot="fixed"
          onIonRefresh={(e) => {
            void qc.invalidateQueries().finally(() => {
              e.detail.complete();
            });
          }}
        >
          <IonRefresherContent />
        </IonRefresher>

        <div className="narrow">
          {me.isError || partner.isError ? (
            <ErrorState
              error={me.error ?? partner.error}
              onRetry={() => {
                void me.refetch();
                void partner.refetch();
              }}
            />
          ) : me.isPending || partner.isPending ? (
            <>
              <SkeletonCard lines={1} />
              <SkeletonCard lines={2} avatar />
              <SkeletonCard lines={2} />
            </>
          ) : (
            <>
              <h1 className="page-greeting">
                {greeting(now)}, {displayNameOf(me.data)}
              </h1>

              {/* Ánimo de hoy */}
              <section className="card" aria-labelledby="mood-title">
                <div className="card__head">
                  <h2 id="mood-title" className="card__title">
                    Ánimo de hoy
                  </h2>
                  <Link to="/moods" className="card__link">
                    Semana <IonIcon icon={chevronForward} aria-hidden="true" />
                  </Link>
                </div>
                {moods.isError ? (
                  <ErrorState error={moods.error} onRetry={() => void moods.refetch()} />
                ) : (
                  <div className="mood-pair">
                    <button
                      type="button"
                      className="mood-slot mood-slot--mine"
                      onClick={() => {
                        setPicking(true);
                      }}
                      aria-label={
                        moods.mine
                          ? `Tu ánimo: ${moodLabel(moods.mine.emoji)}. Cambiar`
                          : 'Registrar tu ánimo de hoy'
                      }
                    >
                      <Avatar path={me.data.avatar_path} name={me.data.display_name} size={40} />
                      <span className="mood-slot__emoji" aria-hidden="true">
                        {moods.isPending ? '…' : (moods.mine?.emoji ?? '➕')}
                      </span>
                      <span className="mood-slot__label">
                        {moods.mine ? moodLabel(moods.mine.emoji) || 'Tú' : '¿Cómo estás?'}
                      </span>
                      {moods.mine?.note && (
                        <span className="mood-slot__note">{moods.mine.note}</span>
                      )}
                    </button>
                    <div className="mood-slot" aria-live="polite">
                      <Avatar
                        path={partner.data.avatar_path}
                        name={partner.data.display_name}
                        size={40}
                      />
                      <span className="mood-slot__emoji" aria-hidden="true">
                        {moods.isPending ? '…' : (moods.partner?.emoji ?? '💭')}
                      </span>
                      <span className="mood-slot__label">
                        {moods.partner
                          ? moodLabel(moods.partner.emoji) || displayNameOf(partner.data)
                          : `${displayNameOf(partner.data)} aún no lo registra`}
                      </span>
                      {moods.partner?.note && (
                        <span className="mood-slot__note">{moods.partner.note}</span>
                      )}
                    </div>
                  </div>
                )}
              </section>

              {/* Próxima fecha */}
              <Link to="/dates" className="card countdown-card">
                {dates.isPending ? (
                  <SkeletonCard lines={1} />
                ) : next ? (
                  <>
                    <span className="countdown-card__emoji" aria-hidden="true">
                      {dateKindInfo(next.row.kind).emoji}
                    </span>
                    <span className="countdown-card__body">
                      <span className="countdown-card__title">{next.row.title}</span>
                      <span className="countdown-card__meta">
                        {formatLongDate(next.occ.date)}
                        {yearsLabel(next.occ, next.row.kind)
                          ? ` · ${yearsLabel(next.occ, next.row.kind) ?? ''}`
                          : ''}
                      </span>
                    </span>
                    <span
                      className={`countdown-card__days ${next.occ.daysLeft === 0 ? 'is-today' : ''}`}
                    >
                      {next.occ.daysLeft === 0 ? (
                        '¡Hoy!'
                      ) : (
                        <>
                          <strong>{next.occ.daysLeft}</strong>
                          <small>{next.occ.daysLeft === 1 ? 'día' : 'días'}</small>
                        </>
                      )}
                    </span>
                    <span className="visually-hidden">{countdownLabel(next.occ.daysLeft)}</span>
                  </>
                ) : (
                  <>
                    <IonIcon
                      icon={calendarOutline}
                      className="countdown-card__emoji"
                      aria-hidden="true"
                    />
                    <span className="countdown-card__body">
                      <span className="countdown-card__title">Añadan su aniversario</span>
                      <span className="countdown-card__meta">
                        Y otras fechas especiales para ver la cuenta regresiva
                      </span>
                    </span>
                  </>
                )}
              </Link>

              <ThinkingOfYouCard />

              <LocationCard />

              <section className="card couple-card" aria-label="Su pareja">
                <div className="couple-card__avatars">
                  <Avatar path={me.data.avatar_path} name={me.data.display_name} size={56} />
                  <span className="couple-card__heart" aria-hidden="true">
                    ♥
                  </span>
                  <Avatar
                    path={partner.data.avatar_path}
                    name={partner.data.display_name}
                    size={56}
                  />
                </div>
                <p className="couple-card__names">
                  {displayNameOf(me.data)} &amp; {displayNameOf(partner.data)}
                </p>
                <p className="couple-card__meta">
                  Juntos en Aliapp desde el {formatLongDate(since)} ·{' '}
                  {daysSince(since, now) === 1 ? '1 día' : `${daysSince(since, now)} días`}
                </p>
              </section>
            </>
          )}
        </div>

        <MoodPickerModal
          isOpen={picking}
          current={moods.mine}
          onClose={() => {
            setPicking(false);
          }}
          onSave={(emoji, note) => {
            setMood(moods.date, emoji, note);
          }}
        />
      </IonContent>
    </IonPage>
  );
}
