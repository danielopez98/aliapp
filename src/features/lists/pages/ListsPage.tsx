import {
  IonButton,
  IonButtons,
  IonContent,
  IonFab,
  IonFabButton,
  IonHeader,
  IonIcon,
  IonPage,
  IonProgressBar,
  IonRefresher,
  IonRefresherContent,
  IonTitle,
  IonToolbar,
} from '@ionic/react';
import { add, listOutline } from 'ionicons/icons';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState, ErrorState, SkeletonCard } from '@/components/StateViews';
import { useLinkedCouple } from '@/features/couple/CoupleContext';
import { ListFormModal } from '../components/ListFormModal';
import { kindInfo, useListActions, useListItems, useLists } from '../hooks';

export function ListsPage() {
  const { userId, couple } = useLinkedCouple();
  const lists = useLists(couple.id);
  const items = useListItems(couple.id);
  const actions = useListActions(couple.id, userId);
  const [creating, setCreating] = useState(false);

  const error = lists.error ?? items.error;

  return (
    <IonPage>
      <IonHeader translucent>
        <IonToolbar>
          <IonTitle>Listas</IonTitle>
          <IonButtons slot="end">
            <IonButton
              aria-label="Nueva lista"
              onClick={() => {
                setCreating(true);
              }}
            >
              <IonIcon slot="icon-only" icon={add} />
            </IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>
      <IonContent fullscreen className="ion-padding">
        <IonRefresher
          slot="fixed"
          onIonRefresh={(e) => {
            void Promise.all([lists.refetch(), items.refetch()]).finally(() => {
              e.detail.complete();
            });
          }}
        >
          <IonRefresherContent />
        </IonRefresher>

        <div className="narrow">
          {error ? (
            <ErrorState
              error={error}
              onRetry={() => {
                void lists.refetch();
                void items.refetch();
              }}
            />
          ) : !lists.lists || items.isPending ? (
            <>
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
            </>
          ) : lists.lists.length === 0 ? (
            <EmptyState
              icon={listOutline}
              title="Aún no tienen listas"
              description="Crea una lista de compras, de pendientes o de ideas para sus citas."
              action={
                <IonButton
                  onClick={() => {
                    setCreating(true);
                  }}
                >
                  Crear primera lista
                </IonButton>
              }
            />
          ) : (
            <ul className="list-cards" aria-label="Sus listas">
              {lists.lists.map((list) => {
                const all = items.byList.get(list.id) ?? [];
                const done = all.filter((i) => i.done).length;
                const info = kindInfo(list.kind);
                return (
                  <li key={list.id}>
                    <Link to={`/lists/${list.id}`} className="card list-card">
                      <span className="list-card__emoji" aria-hidden="true">
                        {info.emoji}
                      </span>
                      <span className="list-card__body">
                        <span className="list-card__title">{list.title}</span>
                        <span className="list-card__meta">
                          {all.length === 0
                            ? 'Vacía'
                            : `${done} de ${all.length} completado${all.length === 1 ? '' : 's'}`}
                        </span>
                        {all.length > 0 && (
                          <IonProgressBar
                            value={done / all.length}
                            aria-label={`Progreso ${Math.round((done / all.length) * 100)}%`}
                          />
                        )}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <IonFab slot="fixed" vertical="bottom" horizontal="end">
          <IonFabButton
            aria-label="Nueva lista"
            onClick={() => {
              setCreating(true);
            }}
          >
            <IonIcon icon={add} />
          </IonFabButton>
        </IonFab>

        <ListFormModal
          isOpen={creating}
          onClose={() => {
            setCreating(false);
          }}
          onSubmit={(title, kind) => {
            actions.createList(title, kind);
          }}
        />
      </IonContent>
    </IonPage>
  );
}
