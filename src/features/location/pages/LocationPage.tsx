import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonPage,
  IonTitle,
  IonToolbar,
} from '@ionic/react';
import { locateOutline, navigateOutline } from 'ionicons/icons';
import { useMemo, useState } from 'react';
import { ErrorState } from '@/components/StateViews';
import { useLinkedCouple } from '@/features/couple/CoupleContext';
import { displayNameOf, useProfile } from '@/features/profile/hooks';
import { useNow } from '@/hooks/useNow';
import { isNative } from '@/lib/platform';
import { CoupleMap, type MapPerson } from '../components/CoupleMap';
import { SharingToggle } from '../components/SharingToggle';
import { ageLabel, directionsUrl, distanceMeters, formatDistance, isLive } from '../geo';
import { useCoupleLocations } from '../hooks';

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase() || '♥';
}

function openExternal(url: string): void {
  // En Android, navegar a una URL externa la abre en Google Maps / el navegador.
  if (isNative) window.location.href = url;
  else window.open(url, '_blank', 'noopener');
}

export function LocationPage() {
  const { userId, partnerId, couple } = useLinkedCouple();
  const me = useProfile(userId);
  const partner = useProfile(partnerId);
  const loc = useCoupleLocations(couple.id, userId, partnerId);
  const now = useNow(30_000);
  const [recenter, setRecenter] = useState(0);
  const partnerName = displayNameOf(partner.data);
  const myName = displayNameOf(me.data);

  const people = useMemo<MapPerson[]>(
    () => [
      {
        key: 'partner',
        label: partnerName,
        initials: initialsOf(partnerName),
        position: loc.partner,
      },
      { key: 'me', label: 'Tú', initials: initialsOf(myName), position: loc.me },
    ],
    [partnerName, myName, loc.partner, loc.me],
  );

  const live = loc.partner ? isLive(loc.partner.recordedAt, now) : false;
  const status = loc.partner
    ? live
      ? 'En vivo'
      : `Actualizado ${ageLabel(loc.partner.recordedAt, now)}`
    : loc.partnerSharing
      ? 'Esperando su ubicación…'
      : 'No está compartiendo su ubicación';

  return (
    <IonPage>
      <IonHeader translucent>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton defaultHref="/home" text="" />
          </IonButtons>
          <IonTitle>Ubicación</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent scrollY={false} className="location-content">
        {loc.query.isError ? (
          <ErrorState error={loc.query.error} onRetry={() => void loc.query.refetch()} />
        ) : (
          <div className="location-layout">
            <CoupleMap people={people} recenterSignal={recenter} />
            <section className="location-panel" aria-label="Detalles de ubicación">
              <div className="location-panel__row">
                <div className="location-panel__who">
                  <span className="location-panel__name">{partnerName}</span>
                  <span
                    className={`location-panel__status ${live ? 'is-live' : ''}`}
                    aria-live="polite"
                  >
                    {status}
                    {loc.partner && loc.me
                      ? ` · a ${formatDistance(distanceMeters(loc.me, loc.partner))}`
                      : ''}
                  </span>
                </div>
                <IonButton
                  fill="clear"
                  aria-label="Centrar el mapa"
                  disabled={!loc.partner && !loc.me}
                  onClick={() => {
                    setRecenter((n) => n + 1);
                  }}
                >
                  <IonIcon slot="icon-only" icon={locateOutline} />
                </IonButton>
              </div>
              {loc.partner && (
                <IonButton
                  expand="block"
                  fill="outline"
                  onClick={() => {
                    if (loc.partner) openExternal(directionsUrl(loc.partner));
                  }}
                >
                  <IonIcon slot="start" icon={navigateOutline} aria-hidden="true" />
                  Cómo llegar
                </IonButton>
              )}
              <SharingToggle />
            </section>
          </div>
        )}
      </IonContent>
    </IonPage>
  );
}
