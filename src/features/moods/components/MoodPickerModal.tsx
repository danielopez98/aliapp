import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonModal,
  IonTextarea,
  IonTitle,
  IonToolbar,
} from '@ionic/react';
import { useState } from 'react';
import type { MoodRow } from '@/lib/sync/tables';
import { MOODS } from '../hooks';

interface Props {
  isOpen: boolean;
  current: MoodRow | undefined;
  onClose: () => void;
  onSave: (emoji: string, note: string | null) => void;
}

/** Selector del ánimo de hoy (emoji + nota opcional). */
export function MoodPickerModal({ isOpen, current, onClose, onSave }: Props) {
  const [emoji, setEmoji] = useState<string | null>(null);
  const [note, setNote] = useState('');

  // Parte del ánimo actual cada vez que se abre (ajuste durante el render).
  const [wasOpen, setWasOpen] = useState(false);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setEmoji(current?.emoji ?? null);
      setNote(current?.note ?? '');
    }
  }

  const save = (): void => {
    if (!emoji) return;
    onSave(emoji, note.trim() ? note.trim().slice(0, 280) : null);
    onClose();
  };

  return (
    <IonModal
      isOpen={isOpen}
      onDidDismiss={onClose}
      initialBreakpoint={0.75}
      breakpoints={[0, 0.75, 1]}
    >
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonButton onClick={onClose}>Cancelar</IonButton>
          </IonButtons>
          <IonTitle>¿Cómo te sientes hoy?</IonTitle>
          <IonButtons slot="end">
            <IonButton strong disabled={!emoji} onClick={save}>
              Guardar
            </IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>
      <IonContent className="ion-padding">
        <div className="mood-grid" role="radiogroup" aria-label="Estado de ánimo">
          {MOODS.map((m) => (
            <button
              key={m.emoji}
              type="button"
              role="radio"
              aria-checked={emoji === m.emoji}
              className={`mood-option ${emoji === m.emoji ? 'is-selected' : ''}`}
              onClick={() => {
                setEmoji(m.emoji);
              }}
            >
              <span className="mood-option__emoji" aria-hidden="true">
                {m.emoji}
              </span>
              <span className="mood-option__label">{m.label}</span>
            </button>
          ))}
        </div>
        <IonTextarea
          fill="outline"
          label="Nota para tu pareja (opcional)"
          labelPlacement="floating"
          autoGrow
          maxlength={280}
          counter
          value={note}
          onIonInput={(e) => {
            setNote(e.detail.value ?? '');
          }}
        />
      </IonContent>
    </IonModal>
  );
}
