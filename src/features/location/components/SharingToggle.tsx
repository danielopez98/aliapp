import { IonButton, IonToggle } from '@ionic/react';
import { useLinkedCouple } from '@/features/couple/CoupleContext';
import { isNative } from '@/lib/platform';
import { useCoupleLocations, useSetSharing } from '../hooks';
import { openLocationSettings, useTrackerState } from '../tracker';

function helpText(
  sharing: boolean,
  state: ReturnType<typeof useTrackerState.getState>['state'],
): string {
  if (!sharing) return 'Tu pareja no ve dónde estás. Actívalo cuando quieras.';
  switch (state) {
    case 'denied':
      return 'Aliapp no tiene permiso de ubicación. Dale permiso en los ajustes del teléfono.';
    case 'unavailable':
      return 'Este navegador no permite la ubicación aquí (necesita https). Usa la app de Android.';
    case 'error':
      return 'No se pudo encender el GPS. Revisa que la ubicación del teléfono esté activada.';
    case 'starting':
      return 'Buscando tu ubicación…';
    default:
      return isNative
        ? 'Se actualiza aunque cierres la app. Verás una notificación fija mientras esté activo.'
        : 'Se actualiza mientras esta pestaña esté abierta.';
  }
}

/** Interruptor para compartir (o pausar) la ubicación propia. */
export function SharingToggle() {
  const { userId, partnerId, couple } = useLinkedCouple();
  const { mineSharing, query } = useCoupleLocations(couple.id, userId, partnerId);
  const setSharing = useSetSharing(couple.id, userId);
  const state = useTrackerState((s) => s.state);
  const checked = setSharing.isPending ? setSharing.variables : mineSharing;

  return (
    <div className="sharing-toggle">
      <IonToggle
        checked={checked}
        disabled={!query.isSuccess || setSharing.isPending}
        onIonChange={(e) => {
          setSharing.mutate(e.detail.checked);
        }}
        justify="space-between"
      >
        Compartir mi ubicación
      </IonToggle>
      <p className="sharing-toggle__help" aria-live="polite">
        {helpText(checked, state)}
      </p>
      {checked && state === 'denied' && isNative && (
        <IonButton size="small" fill="outline" onClick={openLocationSettings}>
          Abrir ajustes
        </IonButton>
      )}
    </div>
  );
}
