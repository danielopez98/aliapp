import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { haptics } from '@/lib/haptics';
import { deleteRow, newRowBase, saveRow, useSyncedRows } from '@/lib/sync/cache';
import { syncKeys, type ListItemRow, type ListRow } from '@/lib/sync/tables';

export type ListKind = ListRow['kind'];

export const LIST_KINDS: { value: ListKind; label: string; emoji: string }[] = [
  { value: 'shopping', label: 'Compras', emoji: '🛒' },
  { value: 'todo', label: 'Pendientes', emoji: '✅' },
  { value: 'date_ideas', label: 'Ideas de citas', emoji: '💡' },
  { value: 'other', label: 'Otra', emoji: '📝' },
];

export function kindInfo(kind: ListKind) {
  return LIST_KINDS.find((k) => k.value === kind) ?? { value: kind, label: 'Otra', emoji: '📝' };
}

const byPosition = <T extends { position: number; created_at: string }>(a: T, b: T): number =>
  a.position - b.position || a.created_at.localeCompare(b.created_at);

export function useLists(coupleId: string) {
  const query = useSyncedRows('lists', coupleId);
  const lists = useMemo(
    () => (query.data ? [...query.data].sort(byPosition) : undefined),
    [query.data],
  );
  return { ...query, lists };
}

export function useListItems(coupleId: string) {
  const query = useSyncedRows('list_items', coupleId);
  const byList = useMemo(() => {
    const map = new Map<string, ListItemRow[]>();
    for (const item of query.data ?? []) {
      const arr = map.get(item.list_id) ?? [];
      arr.push(item);
      map.set(item.list_id, arr);
    }
    for (const arr of map.values()) arr.sort(byPosition);
    return map;
  }, [query.data]);
  return { ...query, byList };
}

/** Acciones sobre listas e ítems (optimistas, encoladas y sincronizadas). */
export function useListActions(coupleId: string, userId: string) {
  const qc = useQueryClient();

  const currentLists = useCallback(
    () => qc.getQueryData<ListRow[]>(syncKeys.table('lists', coupleId)) ?? [],
    [qc, coupleId],
  );
  const currentItems = useCallback(
    () => qc.getQueryData<ListItemRow[]>(syncKeys.table('list_items', coupleId)) ?? [],
    [qc, coupleId],
  );

  const createList = useCallback(
    (title: string, kind: ListKind): ListRow => {
      const max = Math.max(0, ...currentLists().map((l) => l.position));
      haptics.tap();
      return saveRow(qc, 'lists', {
        ...newRowBase(coupleId, userId),
        title,
        kind,
        position: max + 1,
      });
    },
    [qc, coupleId, userId, currentLists],
  );

  const updateList = useCallback(
    (list: ListRow, patch: Partial<Pick<ListRow, 'title' | 'kind'>>): void => {
      saveRow(qc, 'lists', { ...list, ...patch });
    },
    [qc],
  );

  const deleteList = useCallback(
    (list: ListRow): void => {
      haptics.heavy();
      deleteRow(qc, 'lists', coupleId, list.id);
      // Los ítems se borran en cascada en el servidor; aquí se quitan de la caché.
      qc.setQueryData<ListItemRow[]>(syncKeys.table('list_items', coupleId), (rows) =>
        rows?.filter((r) => r.list_id !== list.id),
      );
    },
    [qc, coupleId],
  );

  const addItem = useCallback(
    (listId: string, text: string): void => {
      const siblings = currentItems().filter((i) => i.list_id === listId);
      const max = Math.max(0, ...siblings.map((i) => i.position));
      haptics.tap();
      saveRow(qc, 'list_items', {
        ...newRowBase(coupleId, userId),
        list_id: listId,
        text,
        done: false,
        done_by: null,
        done_at: null,
        position: max + 1,
      });
    },
    [qc, coupleId, userId, currentItems],
  );

  const toggleItem = useCallback(
    (item: ListItemRow): void => {
      const done = !item.done;
      if (done) haptics.success();
      else haptics.tap();
      saveRow(qc, 'list_items', {
        ...item,
        done,
        done_by: done ? userId : null,
        done_at: done ? new Date().toISOString() : null,
      });
    },
    [qc, userId],
  );

  const editItem = useCallback(
    (item: ListItemRow, text: string): void => {
      saveRow(qc, 'list_items', { ...item, text });
    },
    [qc],
  );

  const deleteItem = useCallback(
    (item: ListItemRow): void => {
      haptics.tap();
      deleteRow(qc, 'list_items', coupleId, item.id);
    },
    [qc, coupleId],
  );

  /**
   * Mueve un ítem de `from` a `to` dentro de la lista visible `ordered`.
   * Solo cambia la posición del ítem movido (punto medio entre vecinos), así
   * dos personas reordenando a la vez no se pisan el resto de la lista.
   */
  const moveItem = useCallback(
    (ordered: ListItemRow[], from: number, to: number): void => {
      const moved = ordered[from];
      if (!moved || from === to) return;
      const rest = ordered.filter((_, i) => i !== from);
      const before = rest[to - 1];
      const after = rest[to];
      const position =
        before && after
          ? (before.position + after.position) / 2
          : before
            ? before.position + 1
            : after
              ? after.position - 1
              : 0;
      haptics.tap();
      saveRow(qc, 'list_items', { ...moved, position });
    },
    [qc],
  );

  const clearCompleted = useCallback(
    (listId: string): number => {
      const done = currentItems().filter((i) => i.list_id === listId && i.done);
      for (const item of done) deleteRow(qc, 'list_items', coupleId, item.id);
      if (done.length) haptics.success();
      return done.length;
    },
    [qc, coupleId, currentItems],
  );

  return {
    createList,
    updateList,
    deleteList,
    addItem,
    toggleItem,
    editItem,
    deleteItem,
    moveItem,
    clearCompleted,
  };
}
