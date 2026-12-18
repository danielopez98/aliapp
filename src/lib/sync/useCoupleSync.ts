import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { openPostgresChannel, type PostgresSubscription } from '../realtime';
import { applyRemoteRow, removeCachedRow } from './cache';
import { configureOutbox, flushOutbox } from './outbox';
import { SYNC_TABLES, syncKeys } from './tables';

/**
 * Sincronización en tiempo real de listas, ítems, fechas y ánimos:
 * - INSERT/UPDATE filtrados por pareja se aplican a la caché (gana el updated_at mayor).
 * - DELETE (Realtime solo envía la clave primaria) se quitan por id.
 * - Al (re)conectar se refresca todo y se vacía la cola de cambios pendientes.
 */
export function useCoupleSync(coupleId: string): void {
  const qc = useQueryClient();

  useEffect(() => {
    configureOutbox({
      onStale: (table, cid) => {
        void qc.invalidateQueries({ queryKey: syncKeys.table(table, cid) });
      },
    });

    const subscriptions: PostgresSubscription[] = SYNC_TABLES.flatMap((table) => [
      {
        table,
        event: 'INSERT' as const,
        filter: `couple_id=eq.${coupleId}`,
        onChange: (p) => {
          applyRemoteRow(qc, table, coupleId, p.new);
        },
      },
      {
        table,
        event: 'UPDATE' as const,
        filter: `couple_id=eq.${coupleId}`,
        onChange: (p) => {
          applyRemoteRow(qc, table, coupleId, p.new);
        },
      },
      {
        table,
        event: 'DELETE' as const,
        onChange: (p) => {
          const id = (p.old as { id?: unknown }).id;
          if (typeof id !== 'string') return;
          removeCachedRow(qc, table, coupleId, id);
          // Borrar una lista borra sus ítems en cascada.
          if (table === 'lists') {
            qc.setQueryData<{ list_id: string }[]>(syncKeys.table('list_items', coupleId), (rows) =>
              rows?.filter((r) => r.list_id !== id),
            );
          }
        },
      },
    ]);

    const close = openPostgresChannel({
      name: `sync:${coupleId}`,
      subscriptions,
      onResync: () => {
        void flushOutbox().finally(() => {
          for (const t of SYNC_TABLES) {
            void qc.invalidateQueries({ queryKey: syncKeys.table(t, coupleId) });
          }
        });
      },
    });

    const onOnline = (): void => {
      void flushOutbox();
    };
    window.addEventListener('online', onOnline);
    void flushOutbox();

    return () => {
      window.removeEventListener('online', onOnline);
      close();
    };
  }, [qc, coupleId]);
}
