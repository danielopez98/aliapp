import { create } from 'zustand';
import { notify } from '@/stores/uiStore';
import { reportError, toAppError } from '../errors';
import { newUuid } from '../ids';
import { supabase } from '../supabase';
import type { AnyRow, SyncTable } from './tables';

/**
 * Cola de cambios ("outbox"): toda escritura de las tablas sincronizadas
 * se aplica primero a la caché (optimista) y se encola aquí. La cola se
 * vacía en orden cuando hay conexión; si no la hay, espera y se reintenta
 * al reconectar. Los conflictos los resuelve el servidor por updated_at.
 */
export interface OutboxOp {
  opId: string;
  table: SyncTable;
  type: 'upsert' | 'delete';
  rowId: string;
  coupleId: string;
  row?: AnyRow;
  queuedAt: string;
  attempts: number;
}

/** Persistencia de la cola (IndexedDB / SQLite: ver lib/offline/persist.ts). */
export interface OutboxPersistence {
  load: () => Promise<OutboxOp[]>;
  save: (ops: OutboxOp[]) => Promise<void>;
}

interface OutboxState {
  ops: OutboxOp[];
  flushing: boolean;
  ready: boolean;
}

export const useOutboxStore = create<OutboxState>()(() => ({
  ops: [],
  flushing: false,
  ready: false,
}));

let persistence: OutboxPersistence = {
  load: () => Promise.resolve([]),
  save: () => Promise.resolve(),
};

/** Se llama cuando el servidor rechaza o ignora un cambio: hay que resincronizar. */
let onStale: (table: SyncTable, coupleId: string) => void = () => undefined;

export function configureOutbox(options: {
  persistence?: OutboxPersistence;
  onStale?: (table: SyncTable, coupleId: string) => void;
}): void {
  if (options.persistence) persistence = options.persistence;
  if (options.onStale) onStale = options.onStale;
}

function setOps(ops: OutboxOp[]): void {
  useOutboxStore.setState({ ops });
  persistence.save(ops).catch((e: unknown) => {
    reportError(e, 'outbox save');
  });
}

/** Carga la cola persistida (al arrancar). */
export async function loadOutbox(): Promise<void> {
  try {
    const stored = await persistence.load();
    const current = useOutboxStore.getState().ops;
    // Conserva lo encolado antes de terminar la carga.
    const ids = new Set(current.map((o) => o.opId));
    useOutboxStore.setState({ ops: [...stored.filter((o) => !ids.has(o.opId)), ...current] });
  } catch (e) {
    reportError(e, 'outbox load');
  } finally {
    useOutboxStore.setState({ ready: true });
  }
  void flushOutbox();
}

/** Vacía la cola sin enviarla (al cerrar sesión). */
export function resetOutbox(): void {
  useOutboxStore.setState({ ops: [] });
}

export function pendingOpsFor(table: SyncTable): Map<string, OutboxOp> {
  const map = new Map<string, OutboxOp>();
  for (const op of useOutboxStore.getState().ops) {
    if (op.table === table) map.set(op.rowId, op);
  }
  return map;
}

function enqueue(op: Omit<OutboxOp, 'opId' | 'queuedAt' | 'attempts'>): void {
  const ops = useOutboxStore.getState().ops;
  // Coalescencia: un cambio nuevo sobre la misma fila sustituye al pendiente.
  const rest = ops.filter((o) => !(o.table === op.table && o.rowId === op.rowId));
  setOps([...rest, { ...op, opId: newUuid(), queuedAt: new Date().toISOString(), attempts: 0 }]);
  void flushOutbox();
}

export function enqueueUpsert(table: SyncTable, row: AnyRow): void {
  enqueue({ table, type: 'upsert', rowId: row.id, coupleId: row.couple_id, row });
}

export function enqueueDelete(table: SyncTable, rowId: string, coupleId: string): void {
  enqueue({ table, type: 'delete', rowId, coupleId });
}

function isNetworkError(error: unknown): boolean {
  return toAppError(error).code === 'NETWORK' || !navigator.onLine;
}

async function execute(op: OutboxOp): Promise<'ok' | 'stale'> {
  if (op.type === 'delete') {
    const { error } = await supabase.from(op.table).delete().eq('id', op.rowId);
    if (error) throw error;
    return 'ok';
  }
  const { data, error } = await supabase
    .from(op.table)
    .upsert(op.row as Record<string, unknown>, { onConflict: 'id' })
    .select('id');
  if (error) throw error;
  // Sin filas devueltas = el servidor tenía una versión más reciente.
  return Array.isArray(data) && data.length === 0 ? 'stale' : 'ok';
}

let flushPromise: Promise<void> | null = null;

/** Envía la cola en orden. Idempotente: llamadas simultáneas comparten el envío. */
export function flushOutbox(): Promise<void> {
  if (flushPromise) return flushPromise;
  // Espera a que se cargue la cola guardada para respetar el orden.
  if (!navigator.onLine || !useOutboxStore.getState().ready) return Promise.resolve();
  let stoppedByNetwork = false;
  const run = async (): Promise<void> => {
    useOutboxStore.setState({ flushing: true });
    try {
      for (;;) {
        const op = useOutboxStore.getState().ops[0];
        if (!op) break;
        try {
          const result = await execute(op);
          if (result === 'stale') onStale(op.table, op.coupleId);
          setOps(useOutboxStore.getState().ops.filter((o) => o.opId !== op.opId));
        } catch (error) {
          if (isNetworkError(error)) {
            // Se reintentará al reconectar.
            stoppedByNetwork = true;
            setOps(
              useOutboxStore
                .getState()
                .ops.map((o) => (o.opId === op.opId ? { ...o, attempts: o.attempts + 1 } : o)),
            );
            break;
          }
          // Rechazo permanente (permisos, validación): se descarta y se resincroniza.
          reportError(error, `outbox ${op.table}`);
          notify(`No se pudo guardar un cambio: ${toAppError(error).message}`);
          setOps(useOutboxStore.getState().ops.filter((o) => o.opId !== op.opId));
          onStale(op.table, op.coupleId);
        }
      }
    } finally {
      useOutboxStore.setState({ flushing: false });
    }
  };
  // Se libera en un microtask posterior: si la cola está vacía, run() termina de
  // forma síncrona y liberar dentro de ella dejaría una promesa resuelta "atascada".
  flushPromise = run().finally(() => {
    flushPromise = null;
    // Algo se encoló justo al terminar: se envía también.
    if (!stoppedByNetwork && useOutboxStore.getState().ops.length > 0) void flushOutbox();
  });
  return flushPromise;
}
