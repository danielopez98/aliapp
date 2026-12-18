import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonLabel,
  IonModal,
  IonSegment,
  IonSegmentButton,
  IonTitle,
  IonToolbar,
} from '@ionic/react';
import { useState } from 'react';
import { z } from 'zod';
import { FormInput } from '@/components/FormInput';
import { LIST_KINDS, type ListKind } from '../hooks';

const titleSchema = z.string().trim().min(1, 'Ponle un nombre').max(80, 'Máximo 80 caracteres');

interface Props {
  isOpen: boolean;
  initial?: { title: string; kind: ListKind };
  onClose: () => void;
  onSubmit: (title: string, kind: ListKind) => void;
}

/** Crear o renombrar una lista. */
export function ListFormModal({ isOpen, initial, onClose, onSubmit }: Props) {
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<ListKind>('shopping');
  const [error, setError] = useState<string | undefined>();

  // Reinicia el formulario cada vez que se abre (ajuste durante el render).
  const [wasOpen, setWasOpen] = useState(false);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setTitle(initial?.title ?? '');
      setKind(initial?.kind ?? 'shopping');
      setError(undefined);
    }
  }

  const submit = (): void => {
    const parsed = titleSchema.safeParse(title);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    onSubmit(parsed.data, kind);
    onClose();
  };

  return (
    <IonModal
      isOpen={isOpen}
      onDidDismiss={onClose}
      initialBreakpoint={0.6}
      breakpoints={[0, 0.6, 0.9]}
    >
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonButton onClick={onClose}>Cancelar</IonButton>
          </IonButtons>
          <IonTitle>{initial ? 'Editar lista' : 'Nueva lista'}</IonTitle>
          <IonButtons slot="end">
            <IonButton strong onClick={submit}>
              Guardar
            </IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>
      <IonContent className="ion-padding">
        <form
          className="form-stack"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <FormInput
            label="Nombre de la lista"
            maxlength={80}
            value={title}
            error={error}
            onChange={(v) => {
              setTitle(v);
              setError(undefined);
            }}
            onEnter={submit}
          />
          <IonSegment
            value={kind}
            scrollable
            aria-label="Tipo de lista"
            onIonChange={(e) => {
              const v = LIST_KINDS.find((k) => k.value === e.detail.value);
              if (v) setKind(v.value);
            }}
          >
            {LIST_KINDS.map((k) => (
              <IonSegmentButton key={k.value} value={k.value}>
                <IonLabel>
                  {k.emoji} {k.label}
                </IonLabel>
              </IonSegmentButton>
            ))}
          </IonSegment>
        </form>
      </IonContent>
    </IonModal>
  );
}
