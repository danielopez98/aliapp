import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface ToastMessage {
  id: number;
  message: string;
  tone: 'danger' | 'success' | 'medium';
}

interface UiState {
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
  toasts: ToastMessage[];
  pushToast: (message: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: number) => void;
}

let toastSeq = 0;

/** Estado de UI (no de servidor): tema y cola de avisos. */
export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      theme: 'system',
      setTheme: (theme) => {
        set({ theme });
      },
      toasts: [],
      pushToast: (message, tone = 'danger') => {
        toastSeq += 1;
        const id = toastSeq;
        set((s) => {
          // Evita duplicados idénticos seguidos (p. ej. varias queries sin red).
          if (s.toasts.some((t) => t.message === message)) return s;
          return { toasts: [...s.toasts, { id, message, tone }] };
        });
      },
      dismissToast: (id) => {
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
      },
    }),
    {
      name: 'aliapp-ui',
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ theme: s.theme }),
    },
  ),
);

/** Atajo para mostrar avisos desde fuera de React (p. ej. QueryCache). */
export function notify(message: string, tone: ToastMessage['tone'] = 'danger'): void {
  useUiStore.getState().pushToast(message, tone);
}
