import type { Session } from '@supabase/supabase-js';
import { create } from 'zustand';

export type AuthStatus = 'loading' | 'signedOut' | 'signedIn';

interface AuthState {
  status: AuthStatus;
  session: Session | null;
  setSession: (session: Session | null) => void;
  /** true tras abrir el enlace de recuperación del correo: hay que fijar una contraseña nueva. */
  recovering: boolean;
  setRecovering: (recovering: boolean) => void;
  /**
   * true mientras se canjea el código de recuperación y se guarda la contraseña:
   * la app se queda en la pantalla de recuperación hasta terminar.
   */
  resettingWithCode: boolean;
  setResettingWithCode: (value: boolean) => void;
}

/** Sesión actual de Supabase Auth, alimentada por AuthProvider. */
export const useAuthStore = create<AuthState>()((set) => ({
  status: 'loading',
  session: null,
  setSession: (session) => {
    set({ session, status: session ? 'signedIn' : 'signedOut' });
  },
  recovering: false,
  setRecovering: (recovering) => {
    set({ recovering });
  },
  resettingWithCode: false,
  setResettingWithCode: (resettingWithCode) => {
    set({ resettingWithCode });
  },
}));

/** Id del usuario autenticado. Solo usar dentro de rutas protegidas. */
export function useUserId(): string {
  const id = useAuthStore((s) => s.session?.user.id);
  if (!id) throw new Error('useUserId usado sin sesión activa');
  return id;
}
