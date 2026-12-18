import { isNative } from '../platform';

/**
 * Almacén clave-valor local para el modo sin conexión:
 * - Web/PWA: IndexedDB.
 * - Android: SQLite (@capacitor-community/sqlite).
 * Guarda texto (JSON). Se borra entero al cerrar sesión.
 */
export interface KvStore {
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string) => Promise<void>;
  del: (key: string) => Promise<void>;
  clear: () => Promise<void>;
}

/* ------------------------------ IndexedDB ------------------------------ */

const IDB_NAME = 'aliapp';
const IDB_STORE = 'kv';

function idbOpen(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => {
      resolve(req.result);
    };
    req.onerror = () => {
      reject(req.error ?? new Error('IndexedDB no disponible'));
    };
  });
}

function idbStore(): KvStore {
  let dbPromise: Promise<IDBDatabase> | null = null;
  const db = (): Promise<IDBDatabase> => (dbPromise ??= idbOpen());
  const run = <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) =>
    db().then(
      (d) =>
        new Promise<T>((resolve, reject) => {
          const req = fn(d.transaction(IDB_STORE, mode).objectStore(IDB_STORE));
          req.onsuccess = () => {
            resolve(req.result);
          };
          req.onerror = () => {
            reject(req.error ?? new Error('IndexedDB'));
          };
        }),
    );
  return {
    get: async (key) => {
      const v = await run<unknown>('readonly', (s) => s.get(key));
      return typeof v === 'string' ? v : null;
    },
    set: async (key, value) => {
      await run('readwrite', (s) => s.put(value, key));
    },
    del: async (key) => {
      await run('readwrite', (s) => s.delete(key));
    },
    clear: async () => {
      await run('readwrite', (s) => s.clear());
    },
  };
}

/* ------------------------------- SQLite -------------------------------- */

function sqliteStore(): KvStore {
  const DB = 'aliapp';
  type Conn = Awaited<
    ReturnType<import('@capacitor-community/sqlite').SQLiteConnection['createConnection']>
  >;
  let connPromise: Promise<Conn> | null = null;

  const conn = (): Promise<Conn> =>
    (connPromise ??= (async () => {
      const { CapacitorSQLite, SQLiteConnection } = await import('@capacitor-community/sqlite');
      const sqlite = new SQLiteConnection(CapacitorSQLite);
      const exists = (await sqlite.isConnection(DB, false)).result;
      const c = exists
        ? await sqlite.retrieveConnection(DB, false)
        : await sqlite.createConnection(DB, false, 'no-encryption', 1, false);
      await c.open();
      await c.execute(
        'create table if not exists kv (key text primary key not null, value text not null);',
      );
      return c;
    })());

  return {
    get: async (key) => {
      const res = await (await conn()).query('select value from kv where key = ?;', [key]);
      const row = res.values?.[0] as { value?: unknown } | undefined;
      return typeof row?.value === 'string' ? row.value : null;
    },
    set: async (key, value) => {
      await (
        await conn()
      ).run(
        'insert into kv (key, value) values (?, ?) on conflict(key) do update set value = excluded.value;',
        [key, value],
      );
    },
    del: async (key) => {
      await (await conn()).run('delete from kv where key = ?;', [key]);
    },
    clear: async () => {
      await (await conn()).run('delete from kv;');
    },
  };
}

/* ----------------------------- Respaldo ------------------------------- */

function memoryStore(): KvStore {
  const map = new Map<string, string>();
  return {
    get: (k) => Promise.resolve(map.get(k) ?? null),
    set: (k, v) => {
      map.set(k, v);
      return Promise.resolve();
    },
    del: (k) => {
      map.delete(k);
      return Promise.resolve();
    },
    clear: () => {
      map.clear();
      return Promise.resolve();
    },
  };
}

export const kv: KvStore = isNative
  ? sqliteStore()
  : typeof indexedDB !== 'undefined'
    ? idbStore()
    : memoryStore();

/** Lee un JSON guardado (null si no existe o está corrupto). */
export async function kvGetJson<T>(key: string): Promise<T | null> {
  const raw = await kv.get(key);
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function kvSetJson(key: string, value: unknown): Promise<void> {
  return kv.set(key, JSON.stringify(value));
}
