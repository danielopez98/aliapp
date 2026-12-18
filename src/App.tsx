import { IonApp, IonContent, IonPage } from '@ionic/react';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { ToastHost } from '@/components/ToastHost';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { UpdatePrompt } from '@/features/pwa/UpdatePrompt';
import { useThemeSync } from '@/hooks/useThemeSync';
import { envResult } from '@/lib/env';
import { persistOptions } from '@/lib/offline/persist';
import { queryClient } from '@/lib/queryClient';
import { AppRouter } from '@/routes/AppRouter';

export function App() {
  useThemeSync();

  if (!envResult.ok) return <ConfigError issues={envResult.issues} />;

  return (
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
      <AuthProvider>
        <IonApp>
          <AppRouter />
          <ToastHost />
          <UpdatePrompt />
        </IonApp>
      </AuthProvider>
    </PersistQueryClientProvider>
  );
}

/** Se muestra si faltan variables de entorno (en lugar de fallar en silencio). */
function ConfigError({ issues }: { issues: string[] }) {
  return (
    <IonApp>
      <IonPage>
        <IonContent className="ion-padding">
          <div className="state-view" role="alert">
            <h1 className="state-view__title">Falta configurar Aliapp</h1>
            <p className="state-view__text">
              Crea el archivo <code>.env</code> a partir de <code>.env.example</code> y reinicia.
            </p>
            <ul>
              {issues.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          </div>
        </IonContent>
      </IonPage>
    </IonApp>
  );
}
