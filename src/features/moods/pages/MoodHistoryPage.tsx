import {
  IonBackButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonPage,
  IonTitle,
  IonToolbar,
} from '@ionic/react';
import { ErrorState, SkeletonCard } from '@/components/StateViews';
import { useLinkedCouple } from '@/features/couple/CoupleContext';
import { displayNameOf, useProfile } from '@/features/profile/hooks';
import { useNow } from '@/hooks/useNow';
import type { MoodRow } from '@/lib/sync/tables';
import { moodLabel, useWeekMoods } from '../hooks';

function MoodCell({ mood, who }: { mood: MoodRow | undefined; who: string }) {
  if (!mood) {
    return (
      <span className="week-cell week-cell--empty" aria-label={`${who}: sin registro`}>
        ·
      </span>
    );
  }
  const label = moodLabel(mood.emoji);
  return (
    <span
      className="week-cell"
      title={mood.note ?? label}
      aria-label={`${who}: ${label || mood.emoji}${mood.note ? `. ${mood.note}` : ''}`}
    >
      {mood.emoji}
    </span>
  );
}

/** Historial semanal del ánimo de los dos. */
export function MoodHistoryPage() {
  const { userId, partnerId, couple } = useLinkedCouple();
  const now = useNow(60_000);
  const week = useWeekMoods(couple.id, userId, partnerId, now);
  const me = useProfile(userId);
  const partner = useProfile(partnerId);
  const meName = displayNameOf(me.data, 'Tú');
  const partnerName = displayNameOf(partner.data);
  const notes = week.days
    .flatMap((d) => [
      d.partner?.note ? { who: partnerName, date: d.day, mood: d.partner } : null,
      d.mine?.note ? { who: meName, date: d.day, mood: d.mine } : null,
    ])
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .reverse();

  return (
    <IonPage>
      <IonHeader translucent>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton defaultHref="/home" text="" />
          </IonButtons>
          <IonTitle>Ánimo de la semana</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent fullscreen className="ion-padding">
        <div className="narrow">
          {week.isError ? (
            <ErrorState error={week.error} onRetry={() => void week.refetch()} />
          ) : week.isPending ? (
            <SkeletonCard lines={3} />
          ) : (
            <>
              <section className="card" aria-label="Últimos 7 días">
                <table className="week-table">
                  <thead>
                    <tr>
                      <th scope="col">
                        <span className="visually-hidden">Persona</span>
                      </th>
                      {week.days.map((d) => (
                        <th key={d.date} scope="col">
                          {d.day.toLocaleDateString('es', { weekday: 'narrow' })}
                          <span className="week-table__day">{d.day.getDate()}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th scope="row">{meName}</th>
                      {week.days.map((d) => (
                        <td key={d.date}>
                          <MoodCell mood={d.mine} who={meName} />
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th scope="row">{partnerName}</th>
                      {week.days.map((d) => (
                        <td key={d.date}>
                          <MoodCell mood={d.partner} who={partnerName} />
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </section>
              {notes.length > 0 && (
                <section aria-label="Notas de la semana">
                  <h2 className="section-title">Notas</h2>
                  {notes.map((n) => (
                    <article key={n.mood.id} className="card mood-note">
                      <span className="mood-note__emoji" aria-hidden="true">
                        {n.mood.emoji}
                      </span>
                      <div>
                        <p className="mood-note__meta">
                          {n.who} ·{' '}
                          {n.date.toLocaleDateString('es', { weekday: 'long', day: 'numeric' })}
                        </p>
                        <p className="mood-note__text">{n.mood.note}</p>
                      </div>
                    </article>
                  ))}
                </section>
              )}
            </>
          )}
        </div>
      </IonContent>
    </IonPage>
  );
}
