import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import type { Position } from '../hooks';

export interface MapPerson {
  key: 'me' | 'partner';
  label: string;
  initials: string;
  position: Position | null;
}

interface CoupleMapProps {
  people: MapPerson[];
  /** Cambia este número para volver a encuadrar a los dos. */
  recenterSignal: number;
}

function pinIcon(person: MapPerson): L.DivIcon {
  const el = document.createElement('div');
  el.className = `map-pin map-pin--${person.key}`;
  el.textContent = person.initials;
  return L.divIcon({
    html: el,
    className: 'map-pin-wrap',
    iconSize: [44, 44],
    iconAnchor: [22, 22],
  });
}

/** Mapa (OpenStreetMap) con un marcador por persona y su margen de precisión. */
export function CoupleMap({ people, recenterSignal }: CoupleMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layers = useRef(new Map<string, { marker: L.Marker; circle: L.Circle }>());
  const framed = useRef(false);

  // Crear el mapa una sola vez.
  useEffect(() => {
    if (!box.current) return;
    const m = L.map(box.current, { zoomControl: false, attributionControl: true }).setView(
      [19.4326, -99.1332],
      4,
    );
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap',
    }).addTo(m);
    L.control.zoom({ position: 'topright' }).addTo(m);
    map.current = m;
    // Ionic anima la entrada de la página: recalcular tamaño cuando cambie.
    const ro = new ResizeObserver(() => {
      m.invalidateSize();
    });
    ro.observe(box.current);
    const store = layers.current;
    return () => {
      ro.disconnect();
      m.remove();
      map.current = null;
      store.clear();
      framed.current = false;
    };
  }, []);

  // Actualizar marcadores.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    for (const person of people) {
      const existing = layers.current.get(person.key);
      if (!person.position) {
        if (existing) {
          existing.marker.remove();
          existing.circle.remove();
          layers.current.delete(person.key);
        }
        continue;
      }
      const ll = L.latLng(person.position.lat, person.position.lng);
      const radius = person.position.accuracy ?? 0;
      if (existing) {
        existing.marker.setLatLng(ll);
        existing.circle.setLatLng(ll).setRadius(radius);
      } else {
        const circle = L.circle(ll, {
          radius,
          className: `map-accuracy map-accuracy--${person.key}`,
          interactive: false,
        }).addTo(m);
        const marker = L.marker(ll, { icon: pinIcon(person), title: person.label, keyboard: true })
          .bindTooltip(person.label, { direction: 'top', offset: [0, -24] })
          .addTo(m);
        layers.current.set(person.key, { marker, circle });
      }
    }
    if (!framed.current && layers.current.size > 0) {
      framed.current = true;
      frame(m, people);
    }
  }, [people]);

  // Botón "Centrar".
  useEffect(() => {
    if (recenterSignal > 0 && map.current) frame(map.current, people);
    // Solo al pulsar el botón, no en cada movimiento.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recenterSignal]);

  return (
    <div ref={box} className="couple-map" role="application" aria-label="Mapa con su ubicación" />
  );
}

function frame(m: L.Map, people: MapPerson[]): void {
  const points = people.flatMap((p) =>
    p.position ? [L.latLng(p.position.lat, p.position.lng)] : [],
  );
  const only = points[0];
  if (points.length === 1 && only) m.setView(only, 16);
  else if (points.length > 1)
    m.fitBounds(L.latLngBounds(points), { padding: [60, 60], maxZoom: 17 });
}
