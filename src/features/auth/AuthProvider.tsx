import { useEffect, type ReactNode } from 'react';
import { queryClient } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from './authStore';

/**
 * Sincroniza la sesión de Supabase con el store y limpia la caché al
 * cambiar de usuario. La sesión persiste entre reinicios de la app.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const setSession = useAuthStore((s) => s.setSession);
  const setRecovering = useAuthStore((s) => s.setRecovering);

  useEffect(() => {
    let active = true;
    let currentUser: string | null = null;

    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      currentUser = data.session?.user.id ?? null;
      setSession(data.session);
    });

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      const nextUser = session?.user.id ?? null;
      if (event === 'SIGNED_OUT' || nextUser !== currentUser) queryClient.clear();
      currentUser = nextUser;
      // Con código, la contraseña se fija en la misma pantalla: no hace falta otra.
      if (event === 'PASSWORD_RECOVERY' && !useAuthStore.getState().resettingWithCode) {
        setRecovering(true);
      }
      if (event === 'SIGNED_OUT') setRecovering(false);
      // Diferido: no llamar a Supabase dentro del callback (evita bloqueos).
      setTimeout(() => {
        if (active) setSession(session);
      }, 0);
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [setSession, setRecovering]);

  return <>{children}</>;
}
