import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonFab,
  IonFabButton,
  IonHeader,
  IonIcon,
  IonItem,
  IonItemOption,
  IonItemOptions,
  IonItemSliding,
  IonLabel,
  IonList,
  IonNote,
  IonPage,
  IonTitle,
  IonToolbar,
  useIonAlert,
} from '@ionic/react';
import { add, calendarOutline, notificationsOutline, trashOutline } from 'ionicons/icons';
import { useState } from 'react';
import { EmptyState, ErrorState, SkeletonCard } from '@/components/StateViews';
import { useLinkedCouple } from '@/features/couple/CoupleContext';
import { useNow } from '@/hooks/useNow';
import { formatLongDate } from '@/lib/dates';
import type { ImportantDateRow } from '@/lib/sync/tables';
import { DateFormModal } from '../components/DateFormModal';
import { useDateActions, useImportantDates } from '../hooks';
import { countdownLabel, dateKindInfo, yearsLabel } from '../utils';

function remindersLabel(row: ImportantDateRow): string | null {
  const parts = [
    row.remind_week_before && '1 semana antes',
    row.remind_day_before && '1 día antes',
    row.remind_same_day && 'el mismo día',
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

export function DatesPage() {
  const { userId, couple } = useLinkedCouple();
  const now = useNow(60_000);
  const dates = useImportantDates(couple.id, now);
  const actions = useDateActions(couple.id, userId);
  const [presentAlert] = useIonAlert();
  const [editing, setEditing] = useState<ImportantDateRow | null>(null);
  const [open, setOpen] = useState(false);

  const openNew = (): void => {
    setEditing(null);
    setOpen(true);
  };

  return (
    <IonPage>
      <IonHeader translucent>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton defaultHref="/home" text="" />
          </IonButtons>
          <IonTitle>Fechas importantes</IonTitle>
          <IonButtons slot="end">
            <IonButton aria-label="Nueva fecha" onClick={openNew}>
              <IonIcon slot="icon-only" icon={add} />
            </IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>
      <IonContent fullscreen>
        <div className="narrow">
          {dates.isError ? (
            <ErrorState error={dates.error} onRetry={() => void dates.refetch()} />
          ) : !dates.sorted ? (
            <div className="ion-padding">
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
            </div>
          ) : dates.sorted.length === 0 ? (
            <EmptyState
              icon={calendarOutline}
              title="Sin fechas todavía"
              description="Añade su aniversario, cumpleaños y fechas especiales para ver la cuenta regresiva."
              action={<IonButton onClick={openNew}>Añadir fecha</IonButton>}
            />
          ) : (
            <IonList inset>
              {dates.sorted.map(({ row, occ }) => {
                const info = dateKindInfo(row.kind);
                const years = yearsLabel(occ, row.kind);
                const reminders = remindersLabel(row);
                return (
                  <IonItemSliding key={row.id}>
                    <IonItem
                      button
                      detail={false}
                      onClick={() => {
                        setEditing(row);
                        setOpen(true);
                      }}
                    >
                      <span slot="start" className="date-emoji" aria-hidden="true">
                        {info.emoji}
                      </span>
                      <IonLabel>
                        <h2>{row.title}</h2>
                        <p>
                          {formatLongDate(occ.date)}
                          {years ? ` · ${years}` : ''}
                        </p>
                        {reminders && (
                          <p className="date-reminders">
                            <IonIcon icon={notificationsOutline} aria-hidden="true" /> {reminders}
                          </p>
                        )}
                      </IonLabel>
                      <IonNote
                        slot="end"
                        className={`date-countdown ${occ.daysLeft === 0 ? 'is-today' : ''}`}
                      >
                        {countdownLabel(occ.daysLeft)}
                      </IonNote>
                    </IonItem>
                    <IonItemOptions side="end">
                      <IonItemOption
                        color="danger"
                        onClick={() => {
                          void presentAlert({
                            header: '¿Eliminar fecha?',
                            message: `"${row.title}" se eliminará para los dos.`,
                            buttons: [
                              { text: 'Cancelar', role: 'cancel' },
                              {
                                text: 'Eliminar',
                                role: 'destructive',
                                handler: () => {
                                  actions.remove(row);
                                },
                              },
                            ],
                          });
                        }}
                      >
                        <IonIcon slot="icon-only" icon={trashOutline} aria-label="Eliminar" />
                      </IonItemOption>
                    </IonItemOptions>
                  </IonItemSliding>
                );
              })}
            </IonList>
          )}
        </div>

        <IonFab slot="fixed" vertical="bottom" horizontal="end">
          <IonFabButton aria-label="Nueva fecha" onClick={openNew}>
            <IonIcon icon={add} />
          </IonFabButton>
        </IonFab>

        <DateFormModal
          isOpen={open}
          initial={editing}
          onClose={() => {
            setOpen(false);
          }}
          onSubmit={(input) => {
            if (editing) actions.update(editing, input);
            else actions.create(input);
          }}
        />
      </IonContent>
    </IonPage>
  );
}
