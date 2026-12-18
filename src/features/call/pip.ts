import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { isNative } from '@/lib/platform';

interface CallPipPlugin {
  setActive(options: { active: boolean }): Promise<void>;
  enter(): Promise<void>;
  addListener(
    event: 'pipChanged',
    fn: (data: { inPip: boolean }) => void,
  ): Promise<PluginListenerHandle>;
  addListener(event: 'pipClosed', fn: () => void): Promise<PluginListenerHandle>;
}

/** Cuadro flotante de Android (Picture-in-Picture) para la videollamada. */
const CallPip = registerPlugin<CallPipPlugin>('CallPip');

export const pip = {
  setActive(active: boolean): void {
    if (!isNative) return;
    void CallPip.setActive({ active }).catch(() => undefined);
  },
  enter(): void {
    if (!isNative) return;
    void CallPip.enter().catch(() => undefined);
  },
  onChange(fn: (inPip: boolean) => void): () => void {
    if (!isNative) return () => undefined;
    const handles: Promise<PluginListenerHandle>[] = [
      CallPip.addListener('pipChanged', (d) => {
        fn(d.inPip);
      }),
    ];
    return () => {
      for (const h of handles) void h.then((x) => x.remove()).catch(() => undefined);
    };
  },
  onClosed(fn: () => void): () => void {
    if (!isNative) return () => undefined;
    const h = CallPip.addListener('pipClosed', fn);
    return () => {
      void h.then((x) => x.remove()).catch(() => undefined);
    };
  },
};
