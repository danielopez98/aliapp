import { IonButton, IonIcon, IonSpinner } from '@ionic/react';
import { notificationsOutline } from 'ionicons/icons';
import { useEnablePush, usePushStatus } from './hooks';

const TEXT = {
  unconfigured:
    'Las notificaciones push aún no están configuradas en esta instalación de Aliapp (falta Firebase). Todo lo demás llega en tiempo real con la app abierta.',
  unsupported:
    'Este dispositivo o navegador no admite notificaciones push (en iPhone, instala la app en la pantalla de inicio). Seguirás viendo todo en tiempo real con la app abierta.',
  prompt:
    'Recibe avisos de mensajes, «Pienso en ti», recuerdos y fechas aunque la app esté cerrada.',
  granted: 'Activadas en este dispositivo.',
  denied:
    'Las bloqueaste. Para activarlas, permite las notificaciones de Aliapp en los ajustes del sistema o del navegador.',
} as const;

/** Estado y activación de las notificaciones push de este dispositivo. */
export function NotificationsSection() {
  const status = usePushStatus();
  const enable = useEnablePush();
  const value = status.data;

  return (
    <section className="card" aria-labelledby="push-title">
      <h2 id="push-title" className="card__title">
        <IonIcon icon={notificationsOutline} aria-hidden="true" /> Notificaciones
      </h2>
      {status.isPending ? (
        <IonSpinner name="dots" aria-label="Comprobando" />
      ) : (
        <>
          <p className="card__text" aria-live="polite">
            {TEXT[value ?? 'unsupported']}
          </p>
          {value === 'prompt' && (
            <IonButton
              disabled={enable.isPending}
              onClick={() => {
                enable.mutate();
              }}
            >
              {enable.isPending ? <IonSpinner name="dots" /> : 'Activar notificaciones'}
            </IonButton>
          )}
        </>
      )}
    </section>
  );
}
