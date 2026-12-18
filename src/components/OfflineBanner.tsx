import { IonIcon } from '@ionic/react';
import { cloudOfflineOutline, syncOutline } from 'ionicons/icons';
import { useEffect, useState } from 'react';
import { usePendingStore } from '@/features/chat/pendingStore';
import { useOnline } from '@/hooks/useOnline';
import { useOutboxStore } from '@/lib/sync/outbox';

/** Con conexión, solo se avisa si el envío tarda (evita parpadeos en cada cambio). */
const SLOW_SYNC_MS = 1500;

function plural(n: number, one: string, many: string): string {
  return n === 1 ? `1 ${one}` : `${n} ${many}`;
}

/** Aviso flotante sin conexión, con el número de cambios pendientes de enviar. */
export function OfflineBanner() {
  const online = useOnline();
  const outbox = useOutboxStore((s) => s.ops.length);
  const chatAll = usePendingStore((s) => Object.keys(s.items).length);
  const chatSending = usePendingStore(
    (s) => Object.values(s.items).filter((p) => p.status === 'sending').length,
  );
  // Con conexión, los mensajes "no enviados" se reintentan desde el chat: no cuentan aquí.
  const pending = outbox + (online ? chatSending : chatAll);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!online || pending === 0) {
      const reset = setTimeout(() => {
        setSlow(false);
      }, 0);
      return () => {
        clearTimeout(reset);
      };
    }
    const timer = setTimeout(() => {
      setSlow(true);
    }, SLOW_SYNC_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [online, pending]);

  if (online && (pending === 0 || !slow)) return null;
  return (
    <div className="offline-banner" role="status" aria-live="polite">
      <IonIcon icon={online ? syncOutline : cloudOfflineOutline} aria-hidden="true" />
      {online
        ? `Sincronizando ${plural(pending, 'cambio', 'cambios')}…`
        : pending > 0
          ? `Sin conexión · ${plural(pending, 'cambio pendiente', 'cambios pendientes')}`
          : 'Sin conexión · los cambios se enviarán al volver'}
    </div>
  );
}
