import { registerSW } from 'virtual:pwa-register';
import { create } from 'zustand';
import { isNative } from '@/lib/platform';
import { reportError } from '@/lib/errors';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface PwaState {
  /** Hay una versión nueva esperando: llamar para actualizar y recargar. */
  applyUpdate: (() => void) | null;
  /** El navegador permite instalar la app. */
  installEvent: BeforeInstallPromptEvent | null;
  installed: boolean;
}

export const usePwaStore = create<PwaState>()(() => ({
  applyUpdate: null,
  installEvent: null,
  installed:
    typeof window !== 'undefined' && window.matchMedia('(display-mode: standalone)').matches,
}));

/** Registra el service worker (solo web) y escucha la instalación. */
export function setupPwa(): void {
  if (isNative || !('serviceWorker' in navigator)) return;
  const update = registerSW({
    immediate: true,
    onNeedRefresh() {
      usePwaStore.setState({
        applyUpdate: () => {
          void update(true);
        },
      });
    },
    onRegisterError(error: unknown) {
      reportError(error, 'service worker');
    },
  });
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    usePwaStore.setState({ installEvent: e as BeforeInstallPromptEvent });
  });
  window.addEventListener('appinstalled', () => {
    usePwaStore.setState({ installEvent: null, installed: true });
  });
}

export async function promptInstall(): Promise<void> {
  const event = usePwaStore.getState().installEvent;
  if (!event) return;
  await event.prompt();
  await event.userChoice;
  usePwaStore.setState({ installEvent: null });
}
