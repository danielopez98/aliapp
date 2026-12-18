import {
  IonButton,
  IonButtons,
  IonCheckbox,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonModal,
  IonSegment,
  IonSegmentButton,
  IonTextarea,
  IonTitle,
  IonToggle,
  IonToolbar,
} from '@ionic/react';
import { useState } from 'react';
import { z } from 'zod';
import { FormInput } from '@/components/FormInput';
import { toLocalDateString } from '@/lib/dates';
import type { ImportantDateRow } from '@/lib/sync/tables';
import type { DateInput } from '../hooks';
import { DATE_KINDS } from '../utils';

const formSchema = z.object({
  title: z.string().trim().min(1, 'Ponle un nombre').max(80, 'Máximo 80 caracteres'),
  event_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Elige una fecha'),
  notes: z.string().trim().max(500, 'Máximo 500 caracteres'),
});

interface Props {
  isOpen: boolean;
  initial: ImportantDateRow | null;
  onClose: () => void;
  onSubmit: (input: DateInput) => void;
}

const EMPTY: DateInput = {
  title: '',
  kind: 'anniversary',
  event_date: '',
  yearly: true,
  remind_same_day: true,
  remind_day_before: true,
  remind_week_before: false,
  notes: null,
};

/** Crear o editar una fecha importante con sus recordatorios. */
export function DateFormModal({ isOpen, initial, onClose, onSubmit }: Props) {
  const [values, setValues] = useState<DateInput>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<'title' | 'event_date' | 'notes', string>>>(
    {},
  );

  // Reinicia el formulario cada vez que se abre (ajuste durante el render).
  const [wasOpen, setWasOpen] = useState(false);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) resetFrom(initial);
  }

  function resetFrom(initial: ImportantDateRow | null): void {
    setErrors({});
    setValues(
      initial
        ? {
            title: initial.title,
            kind: initial.kind,
            event_date: initial.event_date,
            yearly: initial.yearly,
            remind_same_day: initial.remind_same_day,
            remind_day_before: initial.remind_day_before,
            remind_week_before: initial.remind_week_before,
            notes: initial.notes,
          }
        : { ...EMPTY, event_date: toLocalDateString() },
    );
  }

  const set = <K extends keyof DateInput>(key: K, value: DateInput[K]): void => {
    setValues((v) => ({ ...v, [key]: value }));
  };

  const submit = (): void => {
    const parsed = formSchema.safeParse({
      title: values.title,
      event_date: values.event_date,
      notes: values.notes ?? '',
    });
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof typeof errors;
        next[key] ??= issue.message;
      }
      setErrors(next);
      return;
    }
    onSubmit({
      ...values,
      title: parsed.data.title,
      event_date: parsed.data.event_date,
      notes: parsed.data.notes || null,
    });
    onClose();
  };

  return (
    <IonModal isOpen={isOpen} onDidDismiss={onClose}>
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonButton onClick={onClose}>Cancelar</IonButton>
          </IonButtons>
          <IonTitle>{initial ? 'Editar fecha' : 'Nueva fecha'}</IonTitle>
          <IonButtons slot="end">
            <IonButton strong onClick={submit}>
              Guardar
            </IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>
      <IonContent className="ion-padding">
        <div className="form-stack narrow">
          <IonSegment
            value={values.kind}
            aria-label="Tipo de fecha"
            onIonChange={(e) => {
              const k = DATE_KINDS.find((d) => d.value === e.detail.value);
              if (k) set('kind', k.value);
            }}
          >
            {DATE_KINDS.map((k) => (
              <IonSegmentButton key={k.value} value={k.value}>
                <IonLabel>
                  {k.emoji} {k.label}
                </IonLabel>
              </IonSegmentButton>
            ))}
          </IonSegment>
          <FormInput
            label="Nombre (p. ej. Nuestro aniversario)"
            maxlength={80}
            value={values.title}
            error={errors.title}
            onChange={(v) => {
              set('title', v);
            }}
          />
          <label className="native-date">
            <span>Fecha</span>
            <input
              type="date"
              value={values.event_date}
              aria-invalid={errors.event_date ? true : undefined}
              onChange={(e) => {
                set('event_date', e.target.value);
              }}
            />
            {errors.event_date && <span className="field-error">{errors.event_date}</span>}
          </label>

          <IonList inset className="settings-list">
            <IonItem>
              <IonToggle
                checked={values.yearly}
                onIonChange={(e) => {
                  set('yearly', e.detail.checked);
                }}
              >
                Se repite cada año
              </IonToggle>
            </IonItem>
            <IonListHeader>
              <IonLabel>Recordatorios (notificación)</IonLabel>
            </IonListHeader>
            <IonItem>
              <IonCheckbox
                checked={values.remind_week_before}
                onIonChange={(e) => {
                  set('remind_week_before', e.detail.checked);
                }}
              >
                1 semana antes
              </IonCheckbox>
            </IonItem>
            <IonItem>
              <IonCheckbox
                checked={values.remind_day_before}
                onIonChange={(e) => {
                  set('remind_day_before', e.detail.checked);
                }}
              >
                1 día antes
              </IonCheckbox>
            </IonItem>
            <IonItem lines="none">
              <IonCheckbox
                checked={values.remind_same_day}
                onIonChange={(e) => {
                  set('remind_same_day', e.detail.checked);
                }}
              >
                El mismo día
              </IonCheckbox>
            </IonItem>
          </IonList>

          <IonTextarea
            fill="outline"
            label="Notas (opcional)"
            labelPlacement="floating"
            autoGrow
            maxlength={500}
            counter
            value={values.notes ?? ''}
            errorText={errors.notes}
            onIonInput={(e) => {
              set('notes', e.detail.value ?? '');
            }}
          />
        </div>
      </IonContent>
    </IonModal>
  );
}
