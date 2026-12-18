import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { enablePush, getPushStatus, listenPushNavigation, refreshPushToken } from './push';

const statusKey = ['push-status'] as const;

export function usePushStatus() {
  return useQuery({ queryKey: statusKey, queryFn: getPushStatus, staleTime: 0 });
}

export function useEnablePush() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: enablePush,
    onSuccess: (status) => {
      qc.setQueryData(statusKey, status);
    },
  });
}

/** Mantiene el token del dispositivo al día y abre la pantalla de cada aviso. */
export function usePushSetup(userId: string): void {
  const navigate = useNavigate();

  useEffect(() => {
    void refreshPushToken();
  }, [userId]);

  useEffect(
    () =>
      listenPushNavigation((url) => {
        navigate(url);
      }),
    [navigate],
  );
}
