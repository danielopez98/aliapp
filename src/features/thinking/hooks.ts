import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { z } from 'zod';
import { create } from 'zustand';
import { toAppError } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { openPostgresChannel } from '@/lib/realtime';
import { supabase } from '@/lib/supabase';

export const thinkingSchema = z.object({
  id: z.uuid(),
  couple_id: z.uuid(),
  created_by: z.uuid(),
  created_at: z.string(),
});
export type ThinkingRow = z.infer<typeof thinkingSchema>;

const HISTORY_LIMIT = 100;

export const thinkingKeys = {
  history: (coupleId: string) => ['thinking', coupleId] as const,
};

async function fetchHistory(coupleId: string): Promise<ThinkingRow[]> {
  const { data, error } = await supabase
    .from('thinking_of_you')
    .select('id, couple_id, created_by, created_at')
    .eq('couple_id', coupleId)
    .order('created_at', { ascending: false })
    .limit(HISTORY_LIMIT);
  if (error) throw toAppError(error);
  return thinkingSchema.array().parse(data);
}

/** Historial (más reciente primero). */
export function useThinkingHistory(coupleId: string) {
  return useQuery({
    queryKey: thinkingKeys.history(coupleId),
    queryFn: () => fetchHistory(coupleId),
    staleTime: 5 * 60_000,
  });
}

function addToCache(qc: QueryClient, row: ThinkingRow): void {
  qc.setQueryData<ThinkingRow[]>(thinkingKeys.history(row.couple_id), (rows) => {
    const list = rows ?? [];
    if (list.some((r) => r.id === row.id)) return list;
    return [row, ...list]
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .slice(0, HISTORY_LIMIT);
  });
}

/** Animación de corazón a pantalla completa (al recibir un "Pienso en ti"). */
interface BurstState {
  seq: number;
  fire: () => void;
}
export const useLoveBurst = create<BurstState>((set) => ({
  seq: 0,
  fire: () => {
    set((s) => ({ seq: s.seq + 1 }));
  },
}));

/**
 * Escucha los "Pienso en ti" en tiempo real (aunque no haya push): añade al
 * historial y, si vienen de la pareja, vibra y muestra el corazón.
 */
export function useThinkingSync(coupleId: string, userId: string): void {
  const qc = useQueryClient();
  useEffect(() => {
    return openPostgresChannel({
      name: `thinking:${coupleId}`,
      subscriptions: [
        {
          table: 'thinking_of_you',
          event: 'INSERT',
          filter: `couple_id=eq.${coupleId}`,
          onChange: (payload) => {
            const parsed = thinkingSchema.safeParse(payload.new);
            if (!parsed.success) return;
            addToCache(qc, parsed.data);
            if (parsed.data.created_by !== userId) {
              haptics.heavy();
              useLoveBurst.getState().fire();
            }
          },
        },
      ],
      onResync: () => {
        void qc.invalidateQueries({ queryKey: thinkingKeys.history(coupleId) });
      },
    });
  }, [qc, coupleId, userId]);
}

/** Envía un "Pienso en ti" (el servidor manda la notificación push). */
export function useSendThinking(coupleId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<ThinkingRow> => {
      const { data, error } = await supabase
        .from('thinking_of_you')
        .insert({ couple_id: coupleId })
        .select('id, couple_id, created_by, created_at')
        .single();
      if (error) throw toAppError(error);
      return thinkingSchema.parse(data);
    },
    onMutate: () => {
      haptics.heavy();
    },
    onSuccess: (row) => {
      haptics.success();
      addToCache(qc, row);
    },
    onError: () => {
      haptics.error();
    },
  });
}

/** Cuenta cuántos se enviaron hoy cada uno (fecha local). */
export function countToday(rows: ThinkingRow[], userId: string, now: Date) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  let mine = 0;
  let theirs = 0;
  for (const r of rows) {
    if (Date.parse(r.created_at) < start) break; // ordenados de más reciente a más antiguo
    if (r.created_by === userId) mine += 1;
    else theirs += 1;
  }
  return { mine, theirs };
}
