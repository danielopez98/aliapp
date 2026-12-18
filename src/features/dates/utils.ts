import { parseLocalDate } from '@/lib/dates';
import type { ImportantDateRow } from '@/lib/sync/tables';

export const DATE_KINDS: { value: ImportantDateRow['kind']; label: string; emoji: string }[] = [
  { value: 'anniversary', label: 'Aniversario', emoji: '💞' },
  { value: 'birthday', label: 'Cumpleaños', emoji: '🎂' },
  { value: 'special', label: 'Especial', emoji: '✨' },
];

export function dateKindInfo(kind: ImportantDateRow['kind']) {
  return (
    DATE_KINDS.find((k) => k.value === kind) ?? { value: kind, label: 'Especial', emoji: '✨' }
  );
}

function isLeap(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function onYear(base: Date, year: number): Date {
  const month = base.getMonth();
  let day = base.getDate();
  // 29 de febrero en años no bisiestos → 28 de febrero.
  if (month === 1 && day === 29 && !isLeap(year)) day = 28;
  return new Date(year, month, day);
}

export interface Occurrence {
  date: Date;
  /** Días que faltan (0 = hoy). Negativo si ya pasó (fechas no anuales). */
  daysLeft: number;
  /** Años que se cumplen en esa ocurrencia (solo fechas anuales). */
  years: number | null;
}

/** Próxima ocurrencia de una fecha importante respecto a `today` (local). */
export function nextOccurrence(row: ImportantDateRow, today: Date = new Date()): Occurrence {
  const base = parseLocalDate(row.event_date);
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  let date = base;
  if (row.yearly) {
    date = onYear(base, start.getFullYear());
    if (date < start) date = onYear(base, start.getFullYear() + 1);
  }
  const daysLeft = Math.round((date.getTime() - start.getTime()) / 86_400_000);
  const years = row.yearly ? date.getFullYear() - base.getFullYear() : null;
  return { date, daysLeft, years };
}

export function countdownLabel(daysLeft: number): string {
  if (daysLeft === 0) return '¡Es hoy!';
  if (daysLeft === 1) return 'Mañana';
  if (daysLeft < 0) return `Hace ${-daysLeft} día${daysLeft === -1 ? '' : 's'}`;
  return `Faltan ${daysLeft} días`;
}

export function yearsLabel(occ: Occurrence, kind: ImportantDateRow['kind']): string | null {
  if (occ.years === null || occ.years <= 0) return null;
  if (kind === 'birthday') return `Cumple ${occ.years}`;
  return `${occ.years} año${occ.years === 1 ? '' : 's'}`;
}
