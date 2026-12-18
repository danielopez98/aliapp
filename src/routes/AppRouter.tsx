import { IonContent, IonPage, IonRouterOutlet } from '@ionic/react';
import { IonReactRouter } from '@ionic/react-router';
import { SplashScreen } from '@capacitor/splash-screen';
import { useEffect } from 'react';
import { Navigate, Route } from 'react-router-dom';
import { ErrorState, FullScreenLoader } from '@/components/StateViews';
import { useAuthStore } from '@/features/auth/authStore';
import { ForgotPasswordPage } from '@/features/auth/pages/ForgotPasswordPage';
import { LoginPage } from '@/features/auth/pages/LoginPage';
import { RegisterPage } from '@/features/auth/pages/RegisterPage';
import { SetNewPasswordPage } from '@/features/auth/pages/SetNewPasswordPage';
import { CoupleProvider } from '@/features/couple/CoupleContext';
import { useCoupleRealtime, useCoupleState } from '@/features/couple/hooks';
import { LinkCouplePage } from '@/features/couple/pages/LinkCouplePage';
import { useAppLifecycle } from '@/hooks/useAppLifecycle';
import { isNative } from '@/lib/platform';
import { TabsLayout } from './TabsLayout';

/**
 * Puerta de la app:
 *   sin sesión        → pantallas de acceso
 *   sesión sin pareja → solo la pantalla de vinculación
 *   pareja vinculada  → pestañas
 */
export function AppRouter() {
  const status = useAuthStore((s) => s.status);
  const userId = useAuthStore((s) => s.session?.user.id);
  const recovering = useAuthStore((s) => s.recovering);
  const resettingWithCode = useAuthStore((s) => s.resettingWithCode);

  useAppLifecycle(status === 'signedIn');

  useEffect(() => {
    if (status !== 'loading' && isNative) void SplashScreen.hide({ fadeOutDuration: 250 });
  }, [status]);

  return (
    <IonReactRouter>
      {status === 'loading' ? (
        <FullScreenLoader />
      ) : status === 'signedOut' || !userId || resettingWithCode ? (
        <AuthRoutes />
      ) : recovering ? (
        <IonRouterOutlet key="recovery">
          <Route path="*" element={<SetNewPasswordPage />} />
        </IonRouterOutlet>
      ) : (
        <CoupleGate userId={userId} key={userId} />
      )}
    </IonReactRouter>
  );
}

function AuthRoutes() {
  return (
    <IonRouterOutlet key="auth">
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="*" element={<Navigate to="/login" replace />} />
    </IonRouterOutlet>
  );
}

function CoupleGate({ userId }: { userId: string }) {
  const coupleState = useCoupleState(userId);
  useCoupleRealtime(userId, coupleState.data);

  if (coupleState.isPending) return <FullScreenLoader />;

  if (coupleState.isError) {
    return (
      <IonPage>
        <IonContent className="ion-padding">
          <ErrorState error={coupleState.error} onRetry={() => void coupleState.refetch()} />
        </IonContent>
      </IonPage>
    );
  }

  const state = coupleState.data;
  if (state.status !== 'linked') {
    return (
      <IonRouterOutlet key="link">
        <Route path="/link" element={<LinkCouplePage state={state} />} />
        <Route path="*" element={<Navigate to="/link" replace />} />
      </IonRouterOutlet>
    );
  }

  return (
    <CoupleProvider value={{ userId, partnerId: state.partnerId, couple: state.couple }}>
      <TabsLayout />
    </CoupleProvider>
  );
}
