import { IonButton, IonIcon } from '@ionic/react';
import { chevronForward, heart } from 'ionicons/icons';
import { Link } from 'react-router-dom';
import { useLinkedCouple } from '@/features/couple/CoupleContext';
import { displayNameOf, useProfile } from '@/features/profile/hooks';
import { useNow } from '@/hooks/useNow';
import { whenLabel } from '@/lib/dates';
import { countToday, useSendThinking, useThinkingHistory } from '../hooks';

/** Botón "Pienso en ti" de Inicio: envía un push instantáneo a la pareja. */
export function ThinkingOfYouCard() {
  const { userId, partnerId, couple } = useLinkedCouple();
  const partner = useProfile(partnerId);
  const history = useThinkingHistory(couple.id);
  const send = useSendThinking(couple.id);
  const now = useNow(60_000);
  const partnerName = displayNameOf(partner.data);
  const rows = history.data ?? [];
  const today = countToday(rows, userId, now);
  const lastReceived = rows.find((r) => r.created_by !== userId);

  return (
    <section className="card card--highlight thinking-card" aria-labelledby="thinking-title">
      <div className="card__head">
        <h2 id="thinking-title" className="card__title">
          Pienso en ti
        </h2>
        <Link to="/thinking" className="card__link">
          Historial <IonIcon icon={chevronForward} aria-hidden="true" />
        </Link>
      </div>
      <IonButton
        className={`thinking-button ${send.isPending ? 'is-sending' : ''}`}
        disabled={send.isPending}
        onClick={() => {
          send.mutate();
        }}
      >
        <IonIcon slot="start" icon={heart} aria-hidden="true" />
        Enviar a {partnerName}
      </IonButton>
      <p className="thinking-meta" aria-live="polite">
        {send.isSuccess && today.mine > 0
          ? `¡Enviado! Hoy has pensado en ${partnerName} ${today.mine === 1 ? '1 vez' : `${today.mine} veces`}.`
          : lastReceived
            ? `${partnerName} pensó en ti ${whenLabel(lastReceived.created_at, now)}${today.theirs > 1 ? ` (${today.theirs} veces hoy)` : ''}`
            : 'Un toque y le llegará una notificación al instante.'}
      </p>
    </section>
  );
}
