import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { haptics } from '@/lib/haptics';
import { deleteRow, newRowBase, saveRow, useSyncedRows } from '@/lib/sync/cache';
import type { ImportantDateRow } from '@/lib/sync/tables';
import { nextOccurrence, type Occurrence } from './utils';

export interface DateWithOccurrence {
  row: ImportantDateRow;
  occ: Occurrence;
}

/** Fechas importantes ordenadas por la próxima ocurrencia (las pasadas, al final). */
export function useImportantDates(coupleId: string, today: Date) {
  const query = useSyncedRows('important_dates', coupleId);
  const dayKey = today.toDateString();
  const sorted = useMemo<DateWithOccurrence[] | undefined>(() => {
    if (!query.data) return undefined;
    const now = new Date(dayKey);
    return query.data
      .map((row) => ({ row, occ: nextOccurrence(row, now) }))
      .sort((a, b) => {
        const pa = a.occ.daysLeft < 0 ? 1 : 0;
        const pb = b.occ.daysLeft < 0 ? 1 : 0;
        return pa - pb || Math.abs(a.occ.daysLeft) - Math.abs(b.occ.daysLeft);
      });
  }, [query.data, dayKey]);
  return { ...query, sorted };
}

export type DateInput = Pick<
  ImportantDateRow,
  | 'title'
  | 'kind'
  | 'event_date'
  | 'yearly'
  | 'remind_same_day'
  | 'remind_day_before'
  | 'remind_week_before'
  | 'notes'
>;

export function useDateActions(coupleId: string, userId: string) {
  const qc = useQueryClient();

  const create = useCallback(
    (input: DateInput): void => {
      haptics.success();
      saveRow(qc, 'important_dates', { ...newRowBase(coupleId, userId), ...input });
    },
    [qc, coupleId, userId],
  );

  const update = useCallback(
    (row: ImportantDateRow, input: DateInput): void => {
      haptics.tap();
      saveRow(qc, 'important_dates', { ...row, ...input });
    },
    [qc],
  );

  const remove = useCallback(
    (row: ImportantDateRow): void => {
      haptics.heavy();
      deleteRow(qc, 'important_dates', coupleId, row.id);
    },
    [qc, coupleId],
  );

  return { create, update, remove };
}
