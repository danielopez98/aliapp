import { IonToast } from '@ionic/react';
import { usePwaStore } from './pwaStore';

/** Aviso de versión nueva de la PWA. */
export function UpdatePrompt() {
  const applyUpdate = usePwaStore((s) => s.applyUpdate);
  return (
    <IonToast
      isOpen={applyUpdate !== null}
      message="Hay una versión nueva de Aliapp."
      position="top"
      buttons={[
        {
          text: 'Actualizar',
          handler: () => {
            applyUpdate?.();
          },
        },
        {
          text: 'Luego',
          role: 'cancel',
          handler: () => {
            usePwaStore.setState({ applyUpdate: null });
          },
        },
      ]}
    />
  );
}
