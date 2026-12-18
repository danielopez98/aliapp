import { useQuery, type QueryClient } from '@tanstack/react-query';
import { toAppError } from '../errors';
import { newUuid } from '../ids';
import { supabase } from '../supabase';
import { enqueueDelete, enqueueUpsert, pendingOpsFor } from './outbox';
import { syncKeys, TABLES, type AnyRow, type SyncTable, type SyncTables } from './tables';

/** Superpone los cambios aún no enviados sobre los datos del servidor. */
function overlayPending<T extends SyncTable>(table: T, rows: SyncTables[T][]): SyncTables[T][] {
  const pending = pendingOpsFor(table);
  if (pending.size === 0) return rows;
  const result = rows
    .filter((r) => pending.get(r.id)?.type !== 'delete')
    .map((r) => {
      const op = pending.get(r.id);
      return op?.type === 'upsert' ? (op.row as SyncTables[T]) : r;
    });
  const present = new Set(result.map((r) => r.id));
  for (const op of pending.values()) {
    if (op.type === 'upsert' && !present.has(op.rowId)) result.push(op.row as SyncTables[T]);
  }
  return result;
}

async function fetchTable<T extends SyncTable>(
  table: T,
  coupleId: string,
): Promise<SyncTables[T][]> {
  const config = TABLES[table];
  let query = supabase.from(table).select(config.columns).eq('couple_id', coupleId);
  if (config.sinceDays) {
    const since = new Date(Date.now() - config.sinceDays.days * 86_400_000);
    query = query.gte(config.sinceDays.column, since.toISOString().slice(0, 10));
  }
  const { data, error } = await query;
  if (error) throw toAppError(error);
  const rows = config.schema.array().parse(data) as SyncTables[T][];
  return overlayPending(table, rows);
}

/** Todas las filas de la pareja para una tabla sincronizada. */
export function useSyncedRows<T extends SyncTable>(table: T, coupleId: string) {
  return useQuery({
    queryKey: syncKeys.table(table, coupleId),
    queryFn: () => fetchTable(table, coupleId),
    staleTime: 5 * 60_000,
  });
}

/** Aplica una fila recibida (Realtime) a la caché si es más reciente. */
export function applyRemoteRow(
  qc: QueryClient,
  table: SyncTable,
  coupleId: string,
  raw: unknown,
): void {
  const parsed = TABLES[table].schema.safeParse(raw);
  if (!parsed.success) return;
  const row = parsed.data as AnyRow;
  if (row.couple_id !== coupleId) return;
  // Un cambio local pendiente sobre la misma fila tiene prioridad visual.
  if (pendingOpsFor(table).has(row.id)) return;
  qc.setQueryData<AnyRow[]>(syncKeys.table(table, coupleId), (rows) => {
    if (!rows) return rows;
    const current = rows.find((r) => r.id === row.id);
    if (current && Date.parse(current.updated_at) > Date.parse(row.updated_at)) return rows;
    return current ? rows.map((r) => (r.id === row.id ? row : r)) : [...rows, row];
  });
}

export function removeCachedRow(
  qc: QueryClient,
  table: SyncTable,
  coupleId: string,
  id: string,
): void {
  qc.setQueryData<{ id: string }[]>(syncKeys.table(table, coupleId), (rows) =>
    rows ? rows.filter((r) => r.id !== id) : rows,
  );
}

/**
 * Escritura optimista: actualiza la caché al instante y encola el envío.
 * Establece updated_at = ahora (momento del cambio) para resolver conflictos.
 */
export function saveRow<T extends SyncTable>(
  qc: QueryClient,
  table: T,
  row: SyncTables[T],
): SyncTables[T] {
  const stamped = { ...row, updated_at: new Date().toISOString() };
  qc.setQueryData<SyncTables[T][]>(syncKeys.table(table, row.couple_id), (rows) => {
    const list = rows ?? [];
    return list.some((r) => r.id === row.id)
      ? list.map((r) => (r.id === row.id ? stamped : r))
      : [...list, stamped];
  });
  enqueueUpsert(table, stamped);
  return stamped;
}

export function deleteRow(qc: QueryClient, table: SyncTable, coupleId: string, id: string): void {
  removeCachedRow(qc, table, coupleId, id);
  enqueueDelete(table, id, coupleId);
}

/** Campos base para una fila nueva creada en el dispositivo. */
export function newRowBase(coupleId: string, userId: string) {
  const now = new Date().toISOString();
  return {
    id: newUuid(),
    couple_id: coupleId,
    created_by: userId,
    created_at: now,
    updated_at: now,
  };
}
