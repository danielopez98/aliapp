import { App as CapApp } from '@capacitor/app';
import { useEffect } from 'react';
import { queryClient } from '@/lib/queryClient';
import { isNative } from '@/lib/platform';
import { supabase } from '@/lib/supabase';

/**
 * Resincroniza al volver a tener conexión o al regresar la app a primer plano:
 * reabre el socket de Realtime y refresca todas las queries activas.
 */
export function useAppLifecycle(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;

    const resync = (): void => {
      if (!supabase.realtime.isConnected()) supabase.realtime.connect();
      void queryClient.invalidateQueries({ type: 'active' });
    };

    window.addEventListener('online', resync);

    let removeNative: () => void;
    if (isNative) {
      const handle = CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          void supabase.auth.startAutoRefresh();
          resync();
        } else {
          void supabase.auth.stopAutoRefresh();
        }
      });
      removeNative = () => {
        void handle.then((h) => h.remove());
      };
    } else {
      const onVisible = (): void => {
        if (document.visibilityState === 'visible') resync();
      };
      document.addEventListener('visibilitychange', onVisible);
      removeNative = () => {
        document.removeEventListener('visibilitychange', onVisible);
      };
    }

    return () => {
      window.removeEventListener('online', resync);
      removeNative();
    };
  }, [enabled]);
}
