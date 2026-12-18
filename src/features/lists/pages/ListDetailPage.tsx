import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonCheckbox,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonItemOption,
  IonItemOptions,
  IonItemSliding,
  IonLabel,
  IonList,
  IonListHeader,
  IonPage,
  IonReorder,
  IonReorderGroup,
  IonTitle,
  IonToolbar,
  useIonActionSheet,
  useIonAlert,
} from '@ionic/react';
import {
  add,
  checkmarkDoneOutline,
  ellipsisVertical,
  reorderFourOutline,
  trashOutline,
} from 'ionicons/icons';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { z } from 'zod';
import { EmptyState, ErrorState, SkeletonCard } from '@/components/StateViews';
import { useLinkedCouple } from '@/features/couple/CoupleContext';
import type { ListItemRow } from '@/lib/sync/tables';
import { notify } from '@/stores/uiStore';
import { ListFormModal } from '../components/ListFormModal';
import { kindInfo, useListActions, useListItems, useLists } from '../hooks';

const itemTextSchema = z.string().trim().min(1).max(300, 'Máximo 300 caracteres');

export function ListDetailPage() {
  const { listId } = useParams<{ listId: string }>();
  const { userId, couple } = useLinkedCouple();
  const lists = useLists(couple.id);
  const items = useListItems(couple.id);
  const actions = useListActions(couple.id, userId);
  const navigate = useNavigate();
  const [presentAlert] = useIonAlert();
  const [presentSheet] = useIonActionSheet();
  const [editing, setEditing] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [draft, setDraft] = useState('');

  const list = lists.lists?.find((l) => l.id === listId);
  const all = useMemo(
    () => (listId ? (items.byList.get(listId) ?? []) : []),
    [items.byList, listId],
  );
  const pending = all.filter((i) => !i.done);
  const done = all.filter((i) => i.done);

  const addDraft = (): void => {
    if (!list) return;
    const parsed = itemTextSchema.safeParse(draft);
    if (!parsed.success) {
      if (draft.trim()) notify(parsed.error.issues[0]?.message ?? 'Texto no válido');
      return;
    }
    actions.addItem(list.id, parsed.data);
    setDraft('');
  };

  const editItem = (item: ListItemRow): void => {
    void presentAlert({
      header: 'Editar',
      inputs: [{ name: 'text', type: 'text', value: item.text, attributes: { maxlength: 300 } }],
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Guardar',
          handler: (data: { text?: string }) => {
            const parsed = itemTextSchema.safeParse(data.text ?? '');
            if (!parsed.success) return false;
            if (parsed.data !== item.text) actions.editItem(item, parsed.data);
            return true;
          },
        },
      ],
    });
  };

  const openMenu = (): void => {
    if (!list) return;
    void presentSheet({
      header: list.title,
      buttons: [
        {
          text: 'Editar nombre o tipo',
          handler: () => {
            setEditing(true);
          },
        },
        {
          text: 'Borrar completados',
          handler: () => {
            const n = actions.clearCompleted(list.id);
            notify(
              n
                ? `${n} elemento${n === 1 ? '' : 's'} eliminado${n === 1 ? '' : 's'}`
                : 'No hay completados',
              'medium',
            );
          },
        },
        {
          text: 'Eliminar lista',
          role: 'destructive',
          handler: () => {
            void presentAlert({
              header: '¿Eliminar la lista?',
              message: `Se borrará "${list.title}" y todos sus elementos para los dos.`,
              buttons: [
                { text: 'Cancelar', role: 'cancel' },
                {
                  text: 'Eliminar',
                  role: 'destructive',
                  handler: () => {
                    actions.deleteList(list);
                    navigate('/lists', { replace: true });
                  },
                },
              ],
            });
          },
        },
        { text: 'Cancelar', role: 'cancel' },
      ],
    });
  };

  const renderItem = (item: ListItemRow, reorderable: boolean) => (
    <IonItemSliding key={item.id}>
      <IonItem className={`list-item ${item.done ? 'list-item--done' : ''}`}>
        <IonCheckbox
          slot="start"
          checked={item.done}
          aria-label={item.done ? `Desmarcar ${item.text}` : `Marcar ${item.text}`}
          onIonChange={() => {
            actions.toggleItem(item);
          }}
        />
        <IonLabel
          className="ion-text-wrap"
          onClick={() => {
            editItem(item);
          }}
        >
          {item.text}
        </IonLabel>
        {reorderable && <IonReorder slot="end" />}
      </IonItem>
      <IonItemOptions side="end">
        <IonItemOption
          color="danger"
          expandable
          onClick={() => {
            actions.deleteItem(item);
          }}
        >
          <IonIcon slot="icon-only" icon={trashOutline} aria-label="Eliminar" />
        </IonItemOption>
      </IonItemOptions>
    </IonItemSliding>
  );

  const loading = !lists.lists || items.isPending;
  const info = list ? kindInfo(list.kind) : null;

  return (
    <IonPage>
      <IonHeader translucent>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton defaultHref="/lists" text="" />
          </IonButtons>
          <IonTitle>{list ? `${info?.emoji ?? ''} ${list.title}` : 'Lista'}</IonTitle>
          {list && (
            <IonButtons slot="end">
              <IonButton
                aria-label={reordering ? 'Terminar de ordenar' : 'Ordenar'}
                aria-pressed={reordering}
                onClick={() => {
                  setReordering((r) => !r);
                }}
              >
                <IonIcon
                  slot="icon-only"
                  icon={reordering ? checkmarkDoneOutline : reorderFourOutline}
                />
              </IonButton>
              <IonButton aria-label="Opciones de la lista" onClick={openMenu}>
                <IonIcon slot="icon-only" icon={ellipsisVertical} />
              </IonButton>
            </IonButtons>
          )}
        </IonToolbar>
      </IonHeader>

      <IonContent fullscreen>
        <div className="narrow">
          {lists.error || items.error ? (
            <ErrorState
              error={lists.error ?? items.error}
              onRetry={() => {
                void lists.refetch();
                void items.refetch();
              }}
            />
          ) : loading ? (
            <div className="ion-padding">
              <SkeletonCard lines={4} />
            </div>
          ) : !list ? (
            <EmptyState
              icon={trashOutline}
              title="Esta lista ya no existe"
              description="Puede que tu pareja la haya eliminado."
              action={
                <IonButton
                  onClick={() => {
                    navigate('/lists', { replace: true });
                  }}
                >
                  Volver a las listas
                </IonButton>
              }
            />
          ) : all.length === 0 ? (
            <EmptyState
              icon={add}
              title="Lista vacía"
              description="Añade el primer elemento con el campo de abajo."
            />
          ) : (
            <>
              <IonList inset aria-label="Pendientes">
                <IonReorderGroup
                  disabled={!reordering}
                  onIonItemReorder={(e) => {
                    actions.moveItem(pending, e.detail.from, e.detail.to);
                    e.detail.complete(false);
                  }}
                >
                  {pending.map((item) => renderItem(item, reordering))}
                </IonReorderGroup>
                {pending.length === 0 && (
                  <IonItem lines="none">
                    <IonLabel color="medium">¡Todo hecho! 🎉</IonLabel>
                  </IonItem>
                )}
              </IonList>
              {done.length > 0 && (
                <IonList inset aria-label="Completados">
                  <IonListHeader>
                    <IonLabel>Completados ({done.length})</IonLabel>
                  </IonListHeader>
                  {done.map((item) => renderItem(item, false))}
                </IonList>
              )}
            </>
          )}
        </div>

        {/* Siempre montado: desmontar un modal abierto deja la pantalla en negro. */}
        <ListFormModal
          isOpen={editing && list !== undefined}
          initial={list ? { title: list.title, kind: list.kind } : undefined}
          onClose={() => {
            setEditing(false);
          }}
          onSubmit={(title, kind) => {
            if (list) actions.updateList(list, { title, kind });
          }}
        />
      </IonContent>

      {list && (
        <IonFooter className="chat-footer">
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              addDraft();
            }}
          >
            <IonInput
              className="composer__input"
              aria-label="Nuevo elemento"
              placeholder="Añadir elemento…"
              maxlength={300}
              value={draft}
              enterkeyhint="done"
              onIonInput={(e) => {
                setDraft(e.detail.value ?? '');
              }}
            />
            <IonButton
              type="submit"
              shape="round"
              className="composer__send"
              aria-label="Añadir"
              disabled={!draft.trim()}
            >
              <IonIcon slot="icon-only" icon={add} />
            </IonButton>
          </form>
        </IonFooter>
      )}
    </IonPage>
  );
}
