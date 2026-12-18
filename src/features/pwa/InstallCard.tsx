import { IonButton, IonIcon } from '@ionic/react';
import { downloadOutline } from 'ionicons/icons';
import { promptInstall, usePwaStore } from './pwaStore';

/** Ofrece instalar la PWA cuando el navegador lo permite. */
export function InstallCard() {
  const canInstall = usePwaStore((s) => s.installEvent !== null && !s.installed);
  if (!canInstall) return null;
  return (
    <section className="card" aria-labelledby="install-title">
      <h2 id="install-title" className="card__title">
        <IonIcon icon={downloadOutline} aria-hidden="true" /> Instalar Aliapp
      </h2>
      <p className="card__text">
        Añádela a tu pantalla de inicio: abre más rápido, funciona sin conexión y recibe
        notificaciones.
      </p>
      <IonButton onClick={() => void promptInstall()}>Instalar</IonButton>
    </section>
  );
}
