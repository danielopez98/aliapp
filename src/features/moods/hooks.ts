import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { toLocalDateString } from '@/lib/dates';
import { deterministicUuid } from '@/lib/ids';
import { haptics } from '@/lib/haptics';
import { saveRow, useSyncedRows } from '@/lib/sync/cache';
import { syncKeys, type MoodRow } from '@/lib/sync/tables';

export const MOODS: { emoji: string; label: string }[] = [
  { emoji: '🥰', label: 'Enamorado/a' },
  { emoji: '😊', label: 'Feliz' },
  { emoji: '😌', label: 'Tranquilo/a' },
  { emoji: '🤩', label: 'Emocionado/a' },
  { emoji: '😴', label: 'Cansado/a' },
  { emoji: '😐', label: 'Normal' },
  { emoji: '😟', label: 'Preocupado/a' },
  { emoji: '😢', label: 'Triste' },
  { emoji: '😤', label: 'Molesto/a' },
  { emoji: '🤒', label: 'Enfermo/a' },
];

export function moodLabel(emoji: string): string {
  return MOODS.find((m) => m.emoji === emoji)?.label ?? '';
}

/**
 * Id determinista por persona y día (UUID derivado de SHA-256): dos
 * dispositivos de la misma persona escriben la misma fila sin duplicarla.
 */
function moodId(userId: string, date: string): string {
  return deterministicUuid(`mood:${userId}:${date}`);
}

export function useMoods(coupleId: string) {
  return useSyncedRows('moods', coupleId);
}

/** Ánimo de hoy de cada uno (fecha local del dispositivo). */
export function useTodayMoods(coupleId: string, userId: string, partnerId: string, today: Date) {
  const query = useMoods(coupleId);
  const date = toLocalDateString(today);
  return useMemo(() => {
    const rows = query.data ?? [];
    return {
      ...query,
      date,
      mine: rows.find((m) => m.created_by === userId && m.mood_date === date),
      partner: rows.find((m) => m.created_by === partnerId && m.mood_date === date),
    };
  }, [query, date, userId, partnerId]);
}

/** Últimos 7 días (de más antiguo a hoy) con el ánimo de cada uno. */
export function useWeekMoods(coupleId: string, userId: string, partnerId: string, today: Date) {
  const query = useMoods(coupleId);
  const dayKey = toLocalDateString(today);
  const days = useMemo(() => {
    const rows = query.data ?? [];
    const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(base);
      d.setDate(base.getDate() - (6 - i));
      const date = toLocalDateString(d);
      return {
        date,
        day: d,
        mine: rows.find((m) => m.created_by === userId && m.mood_date === date),
        partner: rows.find((m) => m.created_by === partnerId && m.mood_date === date),
      };
    });
    // dayKey resume `today` (solo cambia al cambiar de día).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.data, dayKey, userId, partnerId]);
  return { ...query, days };
}

export function useSetMood(coupleId: string, userId: string) {
  const qc = useQueryClient();
  return useCallback(
    (date: string, emoji: string, note: string | null): void => {
      const existing = (qc.getQueryData<MoodRow[]>(syncKeys.table('moods', coupleId)) ?? []).find(
        (m) => m.created_by === userId && m.mood_date === date,
      );
      const now = new Date().toISOString();
      const row: MoodRow = existing
        ? { ...existing, emoji, note }
        : {
            id: moodId(userId, date),
            couple_id: coupleId,
            created_by: userId,
            created_at: now,
            updated_at: now,
            mood_date: date,
            emoji,
            note,
          };
      haptics.success();
      saveRow(qc, 'moods', row);
    },
    [qc, coupleId, userId],
  );
}
