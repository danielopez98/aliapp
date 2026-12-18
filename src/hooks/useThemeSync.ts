import { StatusBar, Style } from '@capacitor/status-bar';
import { useEffect } from 'react';
import { isNative } from '@/lib/platform';
import { useUiStore } from '@/stores/uiStore';

/** Aplica la preferencia de tema (sistema/claro/oscuro) a Ionic y a la barra de estado. */
export function useThemeSync(): void {
  const theme = useUiStore((s) => s.theme);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = (): void => {
      const dark = theme === 'dark' || (theme === 'system' && media.matches);
      document.documentElement.classList.toggle('ion-palette-dark', dark);
      document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
        m.setAttribute('content', dark ? '#1E1517' : '#FFF6F3');
      });
      if (isNative) {
        void StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }).catch(() => undefined);
      }
    };
    apply();
    media.addEventListener('change', apply);
    return () => {
      media.removeEventListener('change', apply);
    };
  }, [theme]);
}
