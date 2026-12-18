import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { z } from 'zod';
import { toAppError } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { openPostgresChannel } from '@/lib/realtime';
import { supabase } from '@/lib/supabase';
import { notify } from '@/stores/uiStore';
import { startTracking, stopTracking } from './tracker';

export const locationSchema = z.object({
  user_id: z.uuid(),
  couple_id: z.uuid(),
  sharing: z.boolean(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  accuracy: z.number().nullable(),
  speed: z.number().nullable(),
  heading: z.number().nullable(),
  recorded_at: z.string().nullable(),
  updated_at: z.string(),
});
export type LocationRow = z.infer<typeof locationSchema>;

/** Posición utilizable: comparte y tiene coordenadas. */
export interface Position {
  lat: number;
  lng: number;
  accuracy: number | null;
  recordedAt: string;
}

const COLUMNS =
  'user_id, couple_id, sharing, lat, lng, accuracy, speed, heading, recorded_at, updated_at';

export const locationKeys = {
  couple: (coupleId: string) => ['locations', coupleId] as const,
};

async function fetchLocations(coupleId: string): Promise<LocationRow[]> {
  const { data, error } = await supabase
    .from('locations')
    .select(COLUMNS)
    .eq('couple_id', coupleId);
  if (error) throw toAppError(error);
  return locationSchema.array().parse(data);
}

export function positionOf(row: LocationRow | undefined): Position | null {
  if (!row?.sharing || row.lat === null || row.lng === null || !row.recorded_at) return null;
  return { lat: row.lat, lng: row.lng, accuracy: row.accuracy, recordedAt: row.recorded_at };
}

/** Ubicación de los dos (la propia y la de la pareja). */
export function useCoupleLocations(coupleId: string, userId: string, partnerId: string) {
  const query = useQuery({
    queryKey: locationKeys.couple(coupleId),
    queryFn: () => fetchLocations(coupleId),
    staleTime: 60_000,
  });
  const rows = query.data ?? [];
  const mine = rows.find((r) => r.user_id === userId);
  const partner = rows.find((r) => r.user_id === partnerId);
  return {
    query,
    mineSharing: mine?.sharing ?? false,
    partnerSharing: partner?.sharing ?? false,
    me: positionOf(mine),
    partner: positionOf(partner),
  };
}

function upsertInCache(qc: QueryClient, coupleId: string, row: LocationRow): void {
  qc.setQueryData<LocationRow[]>(locationKeys.couple(coupleId), (rows) => {
    const others = (rows ?? []).filter((r) => r.user_id !== row.user_id);
    return [...others, row];
  });
}

/** Recibe en tiempo real cada movimiento de la pareja. */
export function useLocationSync(coupleId: string): void {
  const qc = useQueryClient();
  useEffect(() => {
    return openPostgresChannel({
      name: `locations:${coupleId}`,
      subscriptions: [
        {
          table: 'locations',
          filter: `couple_id=eq.${coupleId}`,
          onChange: (payload) => {
            if (payload.eventType === 'DELETE') {
              void qc.invalidateQueries({ queryKey: locationKeys.couple(coupleId) });
              return;
            }
            const parsed = locationSchema.safeParse(payload.new);
            if (parsed.success) upsertInCache(qc, coupleId, parsed.data);
          },
        },
      ],
      onResync: () => {
        void qc.invalidateQueries({ queryKey: locationKeys.couple(coupleId) });
      },
    });
  }, [qc, coupleId]);
}

/**
 * Mantiene el GPS encendido mientras "compartir" está activo. Vive en el
 * layout principal: al cerrar sesión se detiene solo.
 */
export function useLocationTracker(coupleId: string, userId: string, partnerId: string): void {
  const { mineSharing, query } = useCoupleLocations(coupleId, userId, partnerId);
  const ready = query.isSuccess;
  useEffect(() => {
    if (!ready || !mineSharing) return;
    void startTracking();
    return () => {
      void stopTracking();
    };
  }, [ready, mineSharing]);
}

/** Activa o pausa compartir la ubicación propia. */
export function useSetSharing(coupleId: string, userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (sharing: boolean): Promise<boolean> => {
      if (!sharing) await stopTracking();
      const { error } = await supabase.rpc('set_location_sharing', { p_sharing: sharing });
      if (error) throw toAppError(error);
      return sharing;
    },
    onSuccess: (sharing) => {
      haptics.success();
      qc.setQueryData<LocationRow[]>(locationKeys.couple(coupleId), (rows) => {
        const list = rows ?? [];
        const now = new Date().toISOString();
        const current = list.find((r) => r.user_id === userId);
        const next: LocationRow = current
          ? {
              ...current,
              sharing,
              ...(sharing
                ? {}
                : {
                    lat: null,
                    lng: null,
                    accuracy: null,
                    speed: null,
                    heading: null,
                    recorded_at: null,
                  }),
              updated_at: now,
            }
          : {
              user_id: userId,
              couple_id: coupleId,
              sharing,
              lat: null,
              lng: null,
              accuracy: null,
              speed: null,
              heading: null,
              recorded_at: null,
              updated_at: now,
            };
        return [...list.filter((r) => r.user_id !== userId), next];
      });
      notify(
        sharing ? 'Ahora compartes tu ubicación' : 'Dejaste de compartir tu ubicación',
        'success',
      );
    },
    onError: (e) => {
      haptics.error();
      notify(toAppError(e).message);
    },
  });
}
