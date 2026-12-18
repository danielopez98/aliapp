import { IonApp, IonButton, IonContent, IonIcon, IonPage } from '@ionic/react';
import { homeOutline, refreshOutline, warningOutline } from 'ionicons/icons';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { reportError } from '@/lib/errors';

interface Props {
  children: ReactNode;
  /** "page": dentro de una pestaña (envuelve en IonPage). "app": toda la app. */
  scope?: 'page' | 'app';
}

interface State {
  error: unknown;
}

const RELOAD_KEY = 'aliapp-chunk-reload';

/** Tras actualizar la app, un trozo de código viejo puede no existir ya. */
function isChunkError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return /dynamically imported module|Importing a module script failed|Failed to fetch dynamically|ChunkLoadError|Loading chunk/i.test(
    msg,
  );
}

/**
 * Atrapa cualquier error al dibujar una pantalla y muestra una salida
 * (reintentar / volver al inicio) en vez de dejar la pantalla en negro.
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: unknown): State {
    return { error };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    reportError(error, `pantalla: ${info.componentStack?.split('\n')[1]?.trim() ?? ''}`);
    // Código desactualizado: recargar una sola vez trae la versión nueva.
    if (isChunkError(error) && !sessionStorage.getItem(RELOAD_KEY)) {
      sessionStorage.setItem(RELOAD_KEY, '1');
      window.location.reload();
    }
  }

  private retry = (): void => {
    sessionStorage.removeItem(RELOAD_KEY);
    this.setState({ error: null });
  };

  private goHome = (): void => {
    sessionStorage.removeItem(RELOAD_KEY);
    window.location.assign('/');
  };

  override render(): ReactNode {
    if (this.state.error === null) return this.props.children;
    const view = (
      <div className="state-view" role="alert">
        <IonIcon icon={warningOutline} className="state-view__icon" aria-hidden="true" />
        <h2 className="state-view__title">Algo salió mal</h2>
        <p className="state-view__text">
          {isChunkError(this.state.error)
            ? 'Hay una versión nueva de Aliapp. Vuelve a abrirla para cargarla.'
            : 'Esta pantalla tuvo un problema. Tus datos están a salvo.'}
        </p>
        <IonButton onClick={this.retry}>
          <IonIcon slot="start" icon={refreshOutline} aria-hidden="true" />
          Reintentar
        </IonButton>
        <IonButton fill="clear" onClick={this.goHome}>
          <IonIcon slot="start" icon={homeOutline} aria-hidden="true" />
          Volver al inicio
        </IonButton>
      </div>
    );
    const page = (
      <IonPage>
        <IonContent className="ion-padding">{view}</IonContent>
      </IonPage>
    );
    return this.props.scope === 'app' ? <IonApp>{page}</IonApp> : page;
  }
}
