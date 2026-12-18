import { IonIcon } from '@ionic/react';
import { chevronForward, locationOutline } from 'ionicons/icons';
import { Link } from 'react-router-dom';
import { useLinkedCouple } from '@/features/couple/CoupleContext';
import { displayNameOf, useProfile } from '@/features/profile/hooks';
import { useNow } from '@/hooks/useNow';
import { ageLabel, distanceMeters, formatDistance, isLive } from '../geo';
import { useCoupleLocations } from '../hooks';

/** Tarjeta de Inicio: dónde está tu pareja y a qué distancia. Abre el mapa. */
export function LocationCard() {
  const { userId, partnerId, couple } = useLinkedCouple();
  const partner = useProfile(partnerId);
  const loc = useCoupleLocations(couple.id, userId, partnerId);
  const now = useNow(30_000);
  const name = displayNameOf(partner.data);

  let title: string;
  let meta: string;
  let live = false;
  if (loc.query.isPending) {
    title = 'Ubicación';
    meta = 'Cargando…';
  } else if (loc.partner) {
    live = isLive(loc.partner.recordedAt, now);
    title = loc.me
      ? `${name} está a ${formatDistance(distanceMeters(loc.me, loc.partner))}`
      : `Ver dónde está ${name}`;
    meta = live
      ? 'En vivo · toca para ver el mapa'
      : `Actualizado ${ageLabel(loc.partner.recordedAt, now)}`;
  } else if (loc.partnerSharing) {
    title = `${name} comparte su ubicación`;
    meta = 'Esperando su primera posición…';
  } else {
    title = `${name} no está compartiendo su ubicación`;
    meta = loc.mineSharing ? 'Tú sí estás compartiendo la tuya' : 'Toca para activar la tuya';
  }

  return (
    <Link to="/location" className="card location-card" aria-label={`${title}. ${meta}`}>
      <span className={`location-card__icon ${live ? 'is-live' : ''}`} aria-hidden="true">
        <IonIcon icon={locationOutline} />
      </span>
      <span className="location-card__body">
        <span className="location-card__title">{title}</span>
        <span className="location-card__meta">{meta}</span>
      </span>
      <IonIcon icon={chevronForward} className="location-card__chevron" aria-hidden="true" />
    </Link>
  );
}
