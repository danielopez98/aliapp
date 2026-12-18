/** Utilidades de ubicación: distancia y textos legibles. */

export interface LatLng {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_M = 6_371_000;

/** Distancia en metros entre dos puntos (fórmula del haverseno). */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const toRad = (d: number): number => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** "a 80 m", "a 3.4 km", "a 120 km". */
export function formatDistance(meters: number): string {
  if (meters < 1000) return `${String(Math.max(10, Math.round(meters / 10) * 10))} m`;
  const km = meters / 1000;
  return `${km.toLocaleString('es-MX', { maximumFractionDigits: km < 10 ? 1 : 0 })} km`;
}

/** "ahora mismo", "hace 5 min", "hace 2 h", "hace 3 días". */
export function ageLabel(iso: string, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - Date.parse(iso)) / 60_000));
  if (minutes < 1) return 'ahora mismo';
  if (minutes < 60) return `hace ${String(minutes)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${String(hours)} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'hace 1 día' : `hace ${String(days)} días`;
}

/** Se considera "en vivo" si la última posición tiene menos de 5 minutos. */
export function isLive(iso: string, now: Date): boolean {
  return now.getTime() - Date.parse(iso) < 5 * 60_000;
}

/** Enlace para abrir indicaciones hasta ese punto en Google Maps. */
export function directionsUrl(p: LatLng): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${String(p.lat)},${String(p.lng)}`;
}
