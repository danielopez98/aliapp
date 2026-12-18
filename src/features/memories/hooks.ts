import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { reportError } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { compressImage } from '@/lib/image';
import { removeFromBucket, uploadToBucket } from '@/lib/storage';
import { deleteRow, newRowBase, saveRow, useSyncedRows } from '@/lib/sync/cache';
import type { MemoryRow } from '@/lib/sync/tables';

/** Recuerdos ordenados del más reciente al más antiguo y agrupados por mes. */
export function useMemories(coupleId: string) {
  const query = useSyncedRows('memories', coupleId);
  const groups = useMemo(() => {
    const sorted = [...(query.data ?? [])].sort((a, b) =>
      a.taken_on === b.taken_on
        ? Date.parse(b.created_at) - Date.parse(a.created_at)
        : a.taken_on < b.taken_on
          ? 1
          : -1,
    );
    const result: { key: string; label: string; items: MemoryRow[] }[] = [];
    for (const m of sorted) {
      const key = m.taken_on.slice(0, 7);
      let group = result[result.length - 1];
      if (group?.key !== key) {
        const [y, mo] = key.split('-').map(Number);
        const label = new Date(y ?? 2000, (mo ?? 1) - 1, 1).toLocaleDateString('es', {
          month: 'long',
          year: 'numeric',
        });
        group = { key, label, items: [] };
        result.push(group);
      }
      group.items.push(m);
    }
    return { sorted, groups: result };
  }, [query.data]);
  return { ...query, ...groups };
}

export interface NewMemoryInput {
  file: Blob;
  caption: string | null;
  takenOn: string;
}

/**
 * Sube un recuerdo: comprime la foto (y una miniatura) en el dispositivo,
 * la sube al bucket privado y crea la fila (sincronizada al instante).
 */
export function useAddMemory(coupleId: string, userId: string) {
  const qc = useQueryClient();
  return useMutation({
    // El formulario muestra el error en línea.
    meta: { silent: true },
    mutationFn: async ({ file, caption, takenOn }: NewMemoryInput): Promise<MemoryRow> => {
      const base = newRowBase(coupleId, userId);
      const [full, thumb] = await Promise.all([
        compressImage(file, { maxSize: 2048, quality: 0.82 }),
        compressImage(file, { maxSize: 480, quality: 0.72 }),
      ]);
      const imagePath = `${coupleId}/${base.id}.${full.extension}`;
      const thumbPath = `${coupleId}/${base.id}_thumb.${thumb.extension}`;
      await Promise.all([
        uploadToBucket('memories', imagePath, full.blob, full.mime, { upsert: true }),
        uploadToBucket('memories', thumbPath, thumb.blob, thumb.mime, { upsert: true }),
      ]);
      const row: MemoryRow = {
        ...base,
        image_path: imagePath,
        thumb_path: thumbPath,
        width: full.width,
        height: full.height,
        caption,
        taken_on: takenOn,
      };
      return saveRow(qc, 'memories', row);
    },
    onSuccess: () => {
      haptics.success();
    },
    onError: () => {
      haptics.error();
    },
  });
}

export function useMemoryActions() {
  const qc = useQueryClient();
  const update = useCallback(
    (memory: MemoryRow, patch: { caption: string | null; taken_on: string }) => {
      saveRow(qc, 'memories', { ...memory, ...patch });
    },
    [qc],
  );
  const remove = useCallback(
    (memory: MemoryRow) => {
      haptics.heavy();
      deleteRow(qc, 'memories', memory.couple_id, memory.id);
      // Los archivos se borran aparte; si falla (sin red) quedan huérfanos pero inaccesibles.
      removeFromBucket('memories', [memory.image_path, memory.thumb_path]).catch((e: unknown) => {
        reportError(e, 'remove memory files');
      });
    },
    [qc],
  );
  return { update, remove };
}
