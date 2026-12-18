import { useIonToast } from '@ionic/react';
import { useEffect, useRef } from 'react';
import { useUiStore } from '@/stores/uiStore';

/**
 * Muestra la cola de avisos globales de uno en uno.
 *
 * Usa la API imperativa de Ionic: el aviso vive fuera del árbol de React.
 * Un <IonToast> declarativo que se desmonta al cambiar de aviso rompía React
 * ("removeChild") y dejaba la pantalla en negro.
 */
export function ToastHost() {
  const toast = useUiStore((s) => s.toasts[0]);
  const dismiss = useUiStore((s) => s.dismissToast);
  const [present] = useIonToast();
  const shown = useRef<number | null>(null);

  useEffect(() => {
    if (!toast || shown.current === toast.id) return;
    shown.current = toast.id;
    const { id } = toast;
    void present({
      message: toast.message,
      color: toast.tone,
      duration: 3500,
      position: 'top',
      swipeGesture: 'vertical',
      buttons: [{ text: 'OK', role: 'cancel' }],
      onDidDismiss: () => {
        dismiss(id);
      },
    });
  }, [toast, present, dismiss]);

  return null;
}
