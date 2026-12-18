import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonInputOtp,
  IonPage,
  IonSpinner,
  IonText,
  IonTitle,
  IonToolbar,
} from '@ionic/react';
import {
  copyOutline,
  heartCircleOutline,
  keyOutline,
  logOutOutline,
  refreshOutline,
  shareSocialOutline,
} from 'ionicons/icons';
import { useState } from 'react';
import { signOut } from '@/features/auth/api';
import { useUserId } from '@/features/auth/authStore';
import { formatRemaining } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { copyText, shareText } from '@/lib/share';
import { useNow } from '@/hooks/useNow';
import { notify } from '@/stores/uiStore';
import { useCreateCouple, useRedeemInvitation, useRegenerateInvitation } from '../hooks';
import { redeemFormSchema, type CoupleState } from '../schemas';

type Props = { state: Extract<CoupleState, { status: 'none' | 'waiting' }> };

/** Pantalla única mientras no hay vinculación: crear espacio o canjear código. */
export function LinkCouplePage({ state }: Props) {
  return (
    <IonPage>
      <IonHeader translucent>
        <IonToolbar>
          <IonTitle>Vincúlate</IonTitle>
          <IonButtons slot="end">
            <IonButton
              aria-label="Cerrar sesión"
              onClick={() => {
                signOut().catch((e: unknown) => {
                  notify(errorMessage(e));
                });
              }}
            >
              <IonIcon slot="icon-only" icon={logOutOutline} />
            </IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>
      <IonContent className="ion-padding" fullscreen>
        <div className="narrow">
          <div className="hero">
            <IonIcon icon={heartCircleOutline} className="hero__icon" aria-hidden="true" />
            <h1 className="hero__title">Su espacio privado</h1>
            <p className="hero__text">
              Aliapp es solo para ustedes dos. Uno crea el espacio y comparte el código; el otro lo
              escribe.
            </p>
          </div>
          {state.status === 'waiting' ? (
            <>
              <WaitingCard state={state} />
              <div className="divider" role="separator">
                <span>o</span>
              </div>
              <RedeemCard description="¿Tu pareja también creó un espacio? Escribe su código y te unirás al suyo." />
            </>
          ) : (
            <ChooseCards />
          )}
        </div>
      </IonContent>
    </IonPage>
  );
}

function ChooseCards() {
  const userId = useUserId();
  const create = useCreateCouple(userId);

  return (
    <>
      <section className="card" aria-labelledby="create-title">
        <h2 id="create-title" className="card__title">
          Crear nuestro espacio
        </h2>
        <p className="card__text">Obtendrás un código de 6 caracteres válido durante 24 horas.</p>
        <IonButton
          expand="block"
          disabled={create.isPending}
          onClick={() => {
            create.mutate();
          }}
        >
          {create.isPending ? <IonSpinner name="dots" /> : 'Crear espacio de pareja'}
        </IonButton>
      </section>

      <div className="divider" role="separator">
        <span>o</span>
      </div>

      <RedeemCard description="Escribe el código que te compartió tu pareja." />
    </>
  );
}

function RedeemCard({ description }: { description: string }) {
  const userId = useUserId();
  const redeem = useRedeemInvitation(userId);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);

  const submitCode = (): void => {
    const parsed = redeemFormSchema.safeParse({ code });
    if (!parsed.success) {
      setCodeError(parsed.error.issues[0]?.message ?? 'Código no válido');
      haptics.error();
      return;
    }
    setCodeError(null);
    redeem.mutate(parsed.data.code, {
      onError: (e) => {
        setCodeError(errorMessage(e));
      },
    });
  };

  return (
    <section className="card" aria-labelledby="redeem-title">
      <h2 id="redeem-title" className="card__title">
        <IonIcon icon={keyOutline} aria-hidden="true" /> Tengo un código
      </h2>
      <p className="card__text">{description}</p>
      <IonInputOtp
        length={6}
        type="text"
        pattern="[A-HJ-NP-Za-hj-np-z2-9]"
        autocapitalize="characters"
        value={code}
        aria-label="Código de invitación"
        onIonInput={(e) => {
          setCode((e.detail.value ?? '').toUpperCase());
          setCodeError(null);
        }}
        onIonComplete={(e) => {
          setCode((e.detail.value ?? '').toUpperCase());
        }}
      />
      {codeError && (
        <IonText color="danger" role="alert">
          <p className="field-error">{codeError}</p>
        </IonText>
      )}
      <IonButton
        expand="block"
        fill="outline"
        disabled={redeem.isPending || code.length < 6}
        onClick={submitCode}
      >
        {redeem.isPending ? <IonSpinner name="dots" /> : 'Vincularnos'}
      </IonButton>
    </section>
  );
}

function WaitingCard({ state }: { state: Extract<CoupleState, { status: 'waiting' }> }) {
  const userId = useUserId();
  const regenerate = useRegenerateInvitation(userId);
  const now = useNow(15_000);
  const invitation = state.invitation;
  const expired = !invitation || new Date(invitation.expires_at) <= now;

  const shareMessage = invitation
    ? `Únete a nuestro espacio en Aliapp con este código: ${invitation.code}`
    : '';

  return (
    <section className="card card--highlight" aria-labelledby="code-title" aria-live="polite">
      <h2 id="code-title" className="card__title">
        Tu código de invitación
      </h2>
      {expired ? (
        <p className="card__text">Tu código caducó. Genera uno nuevo para compartirlo.</p>
      ) : (
        <>
          <p className="invite-code" aria-label={`Código ${invitation.code.split('').join(' ')}`}>
            {invitation.code}
          </p>
          <p className="card__text">
            Caduca en {formatRemaining(new Date(invitation.expires_at), now)}
          </p>
          <div className="button-row">
            <IonButton
              fill="outline"
              onClick={() => {
                copyText(invitation.code)
                  .then(() => {
                    haptics.tap();
                    notify('Código copiado', 'success');
                  })
                  .catch((e: unknown) => {
                    notify(errorMessage(e));
                  });
              }}
            >
              <IonIcon slot="start" icon={copyOutline} aria-hidden="true" />
              Copiar
            </IonButton>
            <IonButton
              onClick={() => {
                shareText('Aliapp', shareMessage)
                  .then((shared) => {
                    if (!shared)
                      return copyText(shareMessage).then(() => {
                        notify('Mensaje copiado para compartir', 'success');
                      });
                    return undefined;
                  })
                  .catch((e: unknown) => {
                    notify(errorMessage(e));
                  });
              }}
            >
              <IonIcon slot="start" icon={shareSocialOutline} aria-hidden="true" />
              Compartir
            </IonButton>
          </div>
        </>
      )}

      <div className="waiting-indicator">
        <span className="heart-pulse heart-pulse--small" aria-hidden="true" />
        <span>Esperando a que tu pareja se una…</span>
      </div>

      <IonButton
        fill="clear"
        expand="block"
        disabled={regenerate.isPending}
        onClick={() => {
          regenerate.mutate();
        }}
      >
        <IonIcon slot="start" icon={refreshOutline} aria-hidden="true" />
        {regenerate.isPending ? 'Generando…' : 'Generar un código nuevo'}
      </IonButton>
    </section>
  );
}
