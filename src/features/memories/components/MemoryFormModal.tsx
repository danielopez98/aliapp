import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonModal,
  IonSpinner,
  IonTextarea,
  IonTitle,
  IonToolbar,
} from '@ionic/react';
import { imagesOutline } from 'ionicons/icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toLocalDateString } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';
import type { MemoryRow } from '@/lib/sync/tables';

export interface MemoryFormValues {
  file: File | null;
  caption: string | null;
  takenOn: string;
}

interface Props {
  isOpen: boolean;
  /** Recuerdo a editar; sin él, se crea uno nuevo (con foto). */
  memory?: MemoryRow;
  /** URL de la foto actual al editar. */
  currentUrl?: string;
  onClose: () => void;
  onSubmit: (values: MemoryFormValues) => Promise<void>;
}

/** Alta / edición de un recuerdo: foto, descripción y fecha. */
export function MemoryFormModal({ isOpen, memory, currentUrl, onClose, onSubmit }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState('');
  const [takenOn, setTakenOn] = useState(toLocalDateString());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reinicia el formulario cada vez que se abre (ajuste durante el render).
  const [wasOpen, setWasOpen] = useState(false);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setFile(null);
      setCaption(memory?.caption ?? '');
      setTakenOn(memory?.taken_on ?? toLocalDateString());
      setError(null);
      setSaving(false);
    }
  }

  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  const editing = Boolean(memory);
  const canSave = !saving && (editing || file !== null) && /^\d{4}-\d{2}-\d{2}$/.test(takenOn);

  const submit = async (): Promise<void> => {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      await onSubmit({ file, caption: caption.trim() ? caption.trim() : null, takenOn });
      onClose();
    } catch (e) {
      setError(errorMessage(e));
      setSaving(false);
    }
  };

  const shown = preview ?? currentUrl ?? null;

  return (
    <IonModal isOpen={isOpen} onDidDismiss={onClose}>
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonButton onClick={onClose} disabled={saving}>
              Cancelar
            </IonButton>
          </IonButtons>
          <IonTitle>{editing ? 'Editar recuerdo' : 'Nuevo recuerdo'}</IonTitle>
          <IonButtons slot="end">
            <IonButton strong disabled={!canSave} onClick={() => void submit()}>
              {saving ? <IonSpinner name="dots" aria-label="Guardando" /> : 'Guardar'}
            </IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>
      <IonContent className="ion-padding">
        <div className="form-stack narrow">
          {shown ? (
            <img src={shown} alt="Vista previa del recuerdo" className="memory-preview" />
          ) : null}
          {!editing && (
            <>
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  e.target.value = '';
                  if (!f) return;
                  setFile(f);
                  // Fecha sugerida: la de la foto, si es anterior a hoy.
                  if (f.lastModified) {
                    const d = toLocalDateString(new Date(f.lastModified));
                    if (d <= toLocalDateString()) setTakenOn(d);
                  }
                }}
              />
              <IonButton
                fill={file ? 'outline' : 'solid'}
                expand="block"
                disabled={saving}
                onClick={() => fileInput.current?.click()}
              >
                <IonIcon slot="start" icon={imagesOutline} aria-hidden="true" />
                {file ? 'Cambiar foto' : 'Elegir foto'}
              </IonButton>
            </>
          )}
          <IonTextarea
            fill="outline"
            label="Descripción (opcional)"
            labelPlacement="floating"
            autoGrow
            maxlength={500}
            counter
            value={caption}
            disabled={saving}
            onIonInput={(e) => {
              setCaption(e.detail.value ?? '');
            }}
          />
          <label className="native-date">
            <span>Fecha del recuerdo</span>
            <input
              type="date"
              value={takenOn}
              max={toLocalDateString()}
              disabled={saving}
              onChange={(e) => {
                setTakenOn(e.target.value);
              }}
              required
            />
          </label>
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
          {saving && !editing && (
            <p className="card__text" aria-live="polite">
              Comprimiendo y subiendo la foto…
            </p>
          )}
        </div>
      </IonContent>
    </IonModal>
  );
}
