import { create } from 'zustand';
import type { PendingMessage } from './schemas';

interface PendingState {
  /** Mensajes en envío o fallidos, por id. */
  items: Record<string, PendingMessage>;
  add: (message: PendingMessage) => void;
  patch: (id: string, patch: Partial<PendingMessage>) => void;
  remove: (id: string) => void;
  clear: () => void;
}

/** Cola de envío optimista del chat (estado local, no de servidor). */
export const usePendingStore = create<PendingState>()((set) => ({
  items: {},
  add: (message) => {
    set((s) => ({ items: { ...s.items, [message.id]: message } }));
  },
  patch: (id, patch) => {
    set((s) => {
      const current = s.items[id];
      if (!current) return s;
      return { items: { ...s.items, [id]: { ...current, ...patch } } };
    });
  },
  remove: (id) => {
    set((s) => {
      const current = s.items[id];
      if (!current) return s;
      if (current.image) URL.revokeObjectURL(current.image.previewUrl);
      if (current.audio) URL.revokeObjectURL(current.audio.previewUrl);
      const items = { ...s.items };
      // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- clave controlada (uuid)
      delete items[id];
      return { items };
    });
  },
  clear: () => {
    set((s) => {
      for (const p of Object.values(s.items)) {
        if (p.image) URL.revokeObjectURL(p.image.previewUrl);
        if (p.audio) URL.revokeObjectURL(p.audio.previewUrl);
      }
      return { items: {} };
    });
  },
}));
