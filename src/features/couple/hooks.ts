import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { haptics } from '@/lib/haptics';
import { openPostgresChannel } from '@/lib/realtime';
import { profileKeys } from '@/features/profile/hooks';
import { createCouple, fetchCoupleState, redeemInvitation, regenerateInvitation } from './api';
import type { CoupleState } from './schemas';

export const coupleKeys = {
  state: (userId: string) => ['couple-state', userId] as const,
};

export function useCoupleState(userId: string) {
  return useQuery({
    queryKey: coupleKeys.state(userId),
    queryFn: () => fetchCoupleState(userId),
  });
}

/**
 * Escucha en tiempo real los cambios de vinculación (nuevo miembro,
 * invitación renovada) y de los perfiles de ambos.
 */
export function useCoupleRealtime(userId: string, state: CoupleState | undefined) {
  const qc = useQueryClient();
  const coupleId = state && state.status !== 'none' ? state.couple.id : null;
  const partnerId = state?.status === 'linked' ? state.partnerId : null;

  useEffect(() => {
    if (!coupleId) return;
    const refreshCouple = (): void => {
      void qc.invalidateQueries({ queryKey: coupleKeys.state(userId) });
    };
    const ids = partnerId ? `${userId},${partnerId}` : userId;
    return openPostgresChannel({
      name: `couple:${coupleId}`,
      subscriptions: [
        { table: 'couple_members', filter: `couple_id=eq.${coupleId}`, onChange: refreshCouple },
        { table: 'invitations', filter: `couple_id=eq.${coupleId}`, onChange: refreshCouple },
        { table: 'couples', filter: `id=eq.${coupleId}`, onChange: refreshCouple },
        {
          table: 'profiles',
          filter: `id=in.(${ids})`,
          event: 'UPDATE',
          onChange: (payload) => {
            const id = (payload.new as { id?: unknown }).id;
            if (typeof id === 'string')
              void qc.invalidateQueries({ queryKey: profileKeys.one(id) });
          },
        },
      ],
      onResync: () => {
        refreshCouple();
        void qc.invalidateQueries({ queryKey: profileKeys.all });
      },
    });
  }, [qc, userId, coupleId, partnerId]);
}

export function useCreateCouple(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createCouple,
    onSuccess: () => {
      haptics.success();
      void qc.invalidateQueries({ queryKey: coupleKeys.state(userId) });
    },
    onError: () => {
      haptics.error();
    },
  });
}

export function useRegenerateInvitation(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: regenerateInvitation,
    onSuccess: () => {
      haptics.tap();
      void qc.invalidateQueries({ queryKey: coupleKeys.state(userId) });
    },
  });
}

export function useRedeemInvitation(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: redeemInvitation,
    meta: { silent: true },
    onSuccess: () => {
      haptics.success();
      void qc.invalidateQueries({ queryKey: coupleKeys.state(userId) });
    },
    onError: () => {
      haptics.error();
    },
  });
}
