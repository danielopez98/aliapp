const LOCALE = 'es';

/** "23 h 12 min", "5 min" o "menos de 1 min". */
export function formatRemaining(target: Date, now: Date): string {
  const ms = target.getTime() - now.getTime();
  if (ms <= 0) return '0 min';
  const totalMin = Math.floor(ms / 60_000);
  if (totalMin < 1) return 'menos de 1 min';
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

export function formatLongDate(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return d.toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' });
}

/** Días completos transcurridos desde una fecha. */
export function daysSince(iso: string, now: Date = new Date()): number {
  const start = new Date(iso);
  return Math.max(0, Math.floor((now.getTime() - start.getTime()) / 86_400_000));
}

/** Saludo según la hora local. */
export function greeting(now: Date = new Date()): string {
  const h = now.getHours();
  if (h < 6) return 'Buenas noches';
  if (h < 13) return 'Buenos días';
  if (h < 20) return 'Buenas tardes';
  return 'Buenas noches';
}

/** "10:32" en hora local. */
export function formatTime(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return d.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
}

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Diferencia en días naturales (0 = hoy, 1 = ayer…). */
export function calendarDaysAgo(iso: string, now: Date = new Date()): number {
  return Math.round((startOfDay(now) - startOfDay(new Date(iso))) / 86_400_000);
}

/** Etiqueta de separador del chat: "Hoy", "Ayer", "lunes", "3 de marzo de 2026". */
export function dayLabel(iso: string, now: Date = new Date()): string {
  const days = calendarDaysAgo(iso, now);
  if (days === 0) return 'Hoy';
  if (days === 1) return 'Ayer';
  const d = new Date(iso);
  if (days < 7) return d.toLocaleDateString(LOCALE, { weekday: 'long' });
  return formatLongDate(d);
}

/** "últ. vez hoy a las 10:32" / "ayer a las…" / "el 3 de marzo…". */
export function lastSeenLabel(iso: string, now: Date = new Date()): string {
  const days = calendarDaysAgo(iso, now);
  const time = formatTime(iso);
  if (days === 0) return `últ. vez hoy a las ${time}`;
  if (days === 1) return `últ. vez ayer a las ${time}`;
  return `últ. vez el ${formatLongDate(iso)}`;
}

export function isSameDay(a: string, b: string): boolean {
  return startOfDay(new Date(a)) === startOfDay(new Date(b));
}

/** Fecha local en formato YYYY-MM-DD (sin desfase de zona horaria). */
export function toLocalDateString(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Interpreta YYYY-MM-DD como fecha local (a medianoche). */
export function parseLocalDate(value: string): Date {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

/** "hoy a las 10:32", "ayer a las…", "el lunes a las…". */
export function whenLabel(iso: string, now: Date = new Date()): string {
  const day = dayLabel(iso, now);
  const prefix = calendarDaysAgo(iso, now) > 1 ? `el ${day}` : day.toLowerCase();
  return `${prefix} a las ${formatTime(iso)}`;
}
