import {
  IonActionSheet,
  IonButton,
  IonButtons,
  IonContent,
  IonFab,
  IonFabButton,
  IonFooter,
  IonHeader,
  IonIcon,
  IonModal,
  IonPage,
  IonRefresher,
  IonRefresherContent,
  IonSkeletonText,
  IonSpinner,
  IonTitle,
  IonToolbar,
  useIonAlert,
} from '@ionic/react';
import { useQueryClient } from '@tanstack/react-query';
import { add, closeOutline, ellipsisHorizontal, imagesOutline } from 'ionicons/icons';
import { useState } from 'react';
import { EmptyState, ErrorState } from '@/components/StateViews';
import { useLinkedCouple } from '@/features/couple/CoupleContext';
import { displayNameOf, useProfile } from '@/features/profile/hooks';
import { formatLongDate, parseLocalDate } from '@/lib/dates';
import { useSignedUrl } from '@/lib/storage';
import { syncKeys, type MemoryRow } from '@/lib/sync/tables';
import { MemoryFormModal } from '../components/MemoryFormModal';
import { useAddMemory, useMemories, useMemoryActions } from '../hooks';

function MemoryTile({ memory, onOpen }: { memory: MemoryRow; onOpen: () => void }) {
  const thumb = useSignedUrl('memories', memory.thumb_path);
  const label = memory.caption
    ? `${memory.caption}, ${formatLongDate(parseLocalDate(memory.taken_on))}`
    : `Recuerdo del ${formatLongDate(parseLocalDate(memory.taken_on))}`;
  return (
    <button type="button" className="memory-tile" onClick={onOpen} aria-label={label}>
      {thumb.data ? (
        <img src={thumb.data} alt="" loading="lazy" decoding="async" />
      ) : (
        <IonSkeletonText animated style={{ width: '100%', height: '100%', margin: 0 }} />
      )}
    </button>
  );
}

function MemoryViewer({
  memory,
  onClose,
  onEdit,
  onDelete,
}: {
  memory: MemoryRow | null;
  onClose: () => void;
  onEdit: (m: MemoryRow) => void;
  onDelete: (m: MemoryRow) => void;
}) {
  const full = useSignedUrl('memories', memory?.image_path);
  const author = useProfile(memory?.created_by);
  const [actions, setActions] = useState(false);
  return (
    <IonModal isOpen={memory !== null} onDidDismiss={onClose} className="image-viewer">
      <IonHeader>
        <IonToolbar className="viewer-bar">
          <IonButtons slot="start">
            <IonButton onClick={onClose} aria-label="Cerrar">
              <IonIcon slot="icon-only" icon={closeOutline} />
            </IonButton>
          </IonButtons>
          <IonButtons slot="end">
            <IonButton
              onClick={() => {
                setActions(true);
              }}
              aria-label="Opciones del recuerdo"
            >
              <IonIcon slot="icon-only" icon={ellipsisHorizontal} />
            </IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>
      <IonContent className="image-viewer__content">
        {full.isError ? (
          <ErrorState error={full.error} onRetry={() => void full.refetch()} />
        ) : full.data && memory ? (
          <img
            src={full.data}
            alt={memory.caption ?? 'Recuerdo'}
            className="image-viewer__img"
            width={memory.width}
            height={memory.height}
          />
        ) : (
          <div className="fullscreen-loader">
            <IonSpinner aria-label="Cargando foto" />
          </div>
        )}
      </IonContent>
      {memory && (
        <IonFooter>
          <IonToolbar className="viewer-bar">
            <div className="memory-detail">
              <p className="memory-detail__date">
                {formatLongDate(parseLocalDate(memory.taken_on))}
                {author.data ? ` · subido por ${displayNameOf(author.data)}` : ''}
              </p>
              {memory.caption && <p className="memory-detail__caption">{memory.caption}</p>}
            </div>
          </IonToolbar>
        </IonFooter>
      )}
      <IonActionSheet
        isOpen={actions}
        onDidDismiss={() => {
          setActions(false);
        }}
        header="Recuerdo"
        buttons={[
          {
            text: 'Editar descripción y fecha',
            handler: () => {
              if (memory) onEdit(memory);
            },
          },
          {
            text: 'Eliminar',
            role: 'destructive',
            handler: () => {
              if (memory) onDelete(memory);
            },
          },
          { text: 'Cancelar', role: 'cancel' },
        ]}
      />
    </IonModal>
  );
}

/** Álbum de recuerdos compartido. */
export function MemoriesPage() {
  const { userId, couple } = useLinkedCouple();
  const qc = useQueryClient();
  const memories = useMemories(couple.id);
  const addMemory = useAddMemory(couple.id, userId);
  const { update, remove } = useMemoryActions();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<MemoryRow | null>(null);
  const [viewing, setViewing] = useState<MemoryRow | null>(null);
  const editingUrl = useSignedUrl('memories', editing?.thumb_path);
  const [presentAlert] = useIonAlert();

  const confirmDelete = (m: MemoryRow): void => {
    void presentAlert({
      header: '¿Eliminar este recuerdo?',
      message: 'Se borrará la foto para los dos. No se puede deshacer.',
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Eliminar',
          role: 'destructive',
          handler: () => {
            setViewing(null);
            remove(m);
          },
        },
      ],
    });
  };

  return (
    <IonPage>
      <IonHeader translucent>
        <IonToolbar>
          <IonTitle>Recuerdos</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent fullscreen className="ion-padding">
        <IonRefresher
          slot="fixed"
          onIonRefresh={(e) => {
            void qc
              .invalidateQueries({ queryKey: syncKeys.table('memories', couple.id) })
              .finally(() => {
                e.detail.complete();
              });
          }}
        >
          <IonRefresherContent />
        </IonRefresher>
        <div className="narrow">
          {memories.isError ? (
            <ErrorState error={memories.error} onRetry={() => void memories.refetch()} />
          ) : memories.isPending ? (
            <div className="memory-grid" aria-busy="true" aria-label="Cargando recuerdos">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="memory-tile">
                  <IonSkeletonText animated style={{ width: '100%', height: '100%', margin: 0 }} />
                </div>
              ))}
            </div>
          ) : memories.sorted.length === 0 ? (
            <EmptyState
              icon={imagesOutline}
              title="Su álbum está vacío"
              description="Guarden aquí las fotos de los momentos que no quieren olvidar."
              action={
                <IonButton
                  onClick={() => {
                    setCreating(true);
                  }}
                >
                  Añadir el primero
                </IonButton>
              }
            />
          ) : (
            <div className="memory-grid">
              {memories.groups.map((g) => [
                <h2 key={`h-${g.key}`} className="memory-month">
                  {g.label}
                </h2>,
                ...g.items.map((m) => (
                  <MemoryTile
                    key={m.id}
                    memory={m}
                    onOpen={() => {
                      setViewing(m);
                    }}
                  />
                )),
              ])}
            </div>
          )}
        </div>

        <IonFab slot="fixed" vertical="bottom" horizontal="end">
          <IonFabButton
            aria-label="Añadir recuerdo"
            onClick={() => {
              setCreating(true);
            }}
          >
            <IonIcon icon={add} />
          </IonFabButton>
        </IonFab>

        <MemoryViewer
          memory={viewing}
          onClose={() => {
            setViewing(null);
          }}
          onEdit={(m) => {
            setViewing(null);
            setEditing(m);
          }}
          onDelete={confirmDelete}
        />

        <MemoryFormModal
          isOpen={creating}
          onClose={() => {
            setCreating(false);
          }}
          onSubmit={async ({ file, caption, takenOn }) => {
            if (!file) return;
            await addMemory.mutateAsync({ file, caption, takenOn });
          }}
        />
        <MemoryFormModal
          isOpen={editing !== null}
          memory={editing ?? undefined}
          currentUrl={editingUrl.data}
          onClose={() => {
            setEditing(null);
          }}
          onSubmit={({ caption, takenOn }) => {
            if (editing) update(editing, { caption, taken_on: takenOn });
            return Promise.resolve();
          }}
        />
      </IonContent>
    </IonPage>
  );
}
