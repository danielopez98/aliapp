import { IonContent, IonPage } from '@ionic/react';
import type { ReactNode } from 'react';

/** Marco común de las pantallas de acceso. */
export function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <IonPage>
      <IonContent className="ion-padding auth-content" fullscreen>
        <main className="narrow auth-main">
          <div className="brand" aria-hidden="true">
            <svg viewBox="0 0 64 64" width="72" height="72">
              <path
                d="M32 54S10 41 10 25.5C10 17.5 16 11 23.6 11c3.5 0 6.4 1.4 8.4 3.9 2-2.5 4.9-3.9 8.4-3.9C48 11 54 17.5 54 25.5 54 41 32 54 32 54z"
                fill="currentColor"
              />
            </svg>
            <span className="brand__name">Aliapp</span>
          </div>
          <h1 className="auth-title">{title}</h1>
          {subtitle && <p className="auth-subtitle">{subtitle}</p>}
          {children}
        </main>
      </IonContent>
    </IonPage>
  );
}
