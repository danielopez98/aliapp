import {
  IonBadge,
  IonIcon,
  IonLabel,
  IonRouterOutlet,
  IonTabBar,
  IonTabButton,
  IonTabs,
} from '@ionic/react';
import {
  chatbubblesOutline,
  homeOutline,
  imagesOutline,
  listOutline,
  personCircleOutline,
} from 'ionicons/icons';
import { lazy, Suspense, useCallback, useEffect, type ReactNode } from 'react';
import { Navigate, Route } from 'react-router-dom';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { FullScreenLoader } from '@/components/StateViews';
import { useChatSync, useUnreadCount } from '@/features/chat/hooks';
import type { Message } from '@/features/chat/schemas';
import { displayNameOf, useProfile } from '@/features/profile/hooks';
import { notify } from '@/stores/uiStore';
import { ChatPage } from '@/features/chat/pages/ChatPage';
import { PresenceProvider } from '@/features/chat/PresenceProvider';
import { CallProvider } from '@/features/call/CallProvider';
import { useLinkedCouple } from '@/features/couple/CoupleContext';
import { HomePage } from '@/features/home/pages/HomePage';
import { usePushSetup } from '@/features/push/hooks';
import { LoveBurst } from '@/features/thinking/components/LoveBurst';
import { useThinkingSync } from '@/features/thinking/hooks';
import { useLocationSync, useLocationTracker } from '@/features/location/hooks';
import { reportError } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { supabase } from '@/lib/supabase';
import { useCoupleSync } from '@/lib/sync/useCoupleSync';
import { OfflineBanner } from '@/components/OfflineBanner';

// Pantallas secundarias: se cargan bajo demanda para acelerar el arranque.
const ListsPage = lazy(() =>
  import('@/features/lists/pages/ListsPage').then((m) => ({ default: m.ListsPage })),
);
const ListDetailPage = lazy(() =>
  import('@/features/lists/pages/ListDetailPage').then((m) => ({ default: m.ListDetailPage })),
);
const DatesPage = lazy(() =>
  import('@/features/dates/pages/DatesPage').then((m) => ({ default: m.DatesPage })),
);
const MoodHistoryPage = lazy(() =>
  import('@/features/moods/pages/MoodHistoryPage').then((m) => ({ default: m.MoodHistoryPage })),
);
const ThinkingHistoryPage = lazy(() =>
  import('@/features/thinking/pages/ThinkingHistoryPage').then((m) => ({
    default: m.ThinkingHistoryPage,
  })),
);
const MemoriesPage = lazy(() =>
  import('@/features/memories/pages/MemoriesPage').then((m) => ({ default: m.MemoriesPage })),
);
const LocationPage = lazy(() =>
  import('@/features/location/pages/LocationPage').then((m) => ({ default: m.LocationPage })),
);
const ProfilePage = lazy(() =>
  import('@/features/profile/pages/ProfilePage').then((m) => ({ default: m.ProfilePage })),
);

function Lazy({ children }: { children: ReactNode }) {
  return (
    <ErrorBoundary>
      <Suspense fallback={<FullScreenLoader />}>{children}</Suspense>
    </ErrorBoundary>
  );
}

/** Descarga las pantallas secundarias en segundo plano: al abrirlas ya están listas. */
function usePreloadScreens(): void {
  useEffect(() => {
    const load = (): void => {
      void Promise.allSettled([
        import('@/features/lists/pages/ListsPage'),
        import('@/features/lists/pages/ListDetailPage'),
        import('@/features/dates/pages/DatesPage'),
        import('@/features/moods/pages/MoodHistoryPage'),
        import('@/features/thinking/pages/ThinkingHistoryPage'),
        import('@/features/memories/pages/MemoriesPage'),
        import('@/features/location/pages/LocationPage'),
        import('@/features/profile/pages/ProfilePage'),
      ]);
    };
    const id = window.setTimeout(load, 1500);
    return () => {
      window.clearTimeout(id);
    };
  }, []);
}

interface TabDef {
  tab: string;
  href: string;
  label: string;
  icon: string;
}

const TABS: TabDef[] = [
  { tab: 'home', href: '/home', label: 'Inicio', icon: homeOutline },
  { tab: 'chat', href: '/chat', label: 'Chat', icon: chatbubblesOutline },
  { tab: 'lists', href: '/lists', label: 'Listas', icon: listOutline },
  { tab: 'memories', href: '/memories', label: 'Recuerdos', icon: imagesOutline },
  { tab: 'profile', href: '/profile', label: 'Perfil', icon: personCircleOutline },
];

/** Con la app abierta y fuera del chat, avisa con un banner (como WhatsApp). */
function useIncomingBanner(partnerId: string): (message: Message) => void {
  const partner = useProfile(partnerId);
  const name = displayNameOf(partner.data);
  return useCallback(
    (message: Message) => {
      if (window.location.pathname.startsWith('/chat')) return;
      const preview = message.audio_path
        ? '🎤 Mensaje de voz'
        : message.image_path
          ? `📷 ${message.body ?? 'Foto'}`
          : (message.body ?? 'Nuevo mensaje');
      notify(`💬 ${name}: ${preview.length > 90 ? `${preview.slice(0, 89)}…` : preview}`, 'medium');
    },
    [name],
  );
}

/** Guarda la zona horaria del dispositivo (para enviar recordatorios a las 9:00 locales). */
function useCoupleTimezone(coupleId: string): void {
  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!tz) return;
    void supabase.rpc('set_couple_timezone', { p_timezone: tz }).then(({ error }) => {
      if (error) reportError(error, 'set timezone');
    });
  }, [coupleId]);
}

export function TabsLayout() {
  const { userId, partnerId, couple } = useLinkedCouple();
  // Sincronización global: chat, listas/fechas/ánimo/recuerdos, "Pienso en ti" y push.
  useChatSync(couple.id, userId, useIncomingBanner(partnerId));
  useCoupleSync(couple.id);
  useThinkingSync(couple.id, userId);
  usePushSetup(userId);
  useCoupleTimezone(couple.id);
  usePreloadScreens();
  useLocationSync(couple.id);
  useLocationTracker(couple.id, userId, partnerId);
  const unread = useUnreadCount(couple.id, userId);
  const unreadCount = unread.data ?? 0;

  return (
    <PresenceProvider coupleId={couple.id} userId={userId} partnerId={partnerId}>
      <CallProvider>
        <OfflineBanner />
        <IonTabs>
          <IonRouterOutlet key="tabs">
            <Route
              path="/home"
              element={
                <ErrorBoundary>
                  <HomePage />
                </ErrorBoundary>
              }
            />
            <Route
              path="/chat"
              element={
                <ErrorBoundary>
                  <ChatPage />
                </ErrorBoundary>
              }
            />
            <Route
              path="/lists"
              element={
                <Lazy>
                  <ListsPage />
                </Lazy>
              }
            />
            <Route
              path="/lists/:listId"
              element={
                <Lazy>
                  <ListDetailPage />
                </Lazy>
              }
            />
            <Route
              path="/dates"
              element={
                <Lazy>
                  <DatesPage />
                </Lazy>
              }
            />
            <Route
              path="/moods"
              element={
                <Lazy>
                  <MoodHistoryPage />
                </Lazy>
              }
            />
            <Route
              path="/thinking"
              element={
                <Lazy>
                  <ThinkingHistoryPage />
                </Lazy>
              }
            />
            <Route
              path="/memories"
              element={
                <Lazy>
                  <MemoriesPage />
                </Lazy>
              }
            />
            <Route
              path="/location"
              element={
                <Lazy>
                  <LocationPage />
                </Lazy>
              }
            />
            <Route
              path="/profile"
              element={
                <Lazy>
                  <ProfilePage />
                </Lazy>
              }
            />
            <Route path="*" element={<Navigate to="/home" replace />} />
          </IonRouterOutlet>
          <IonTabBar slot="bottom" className="app-tabbar">
            {TABS.map((t) => (
              <IonTabButton
                key={t.tab}
                tab={t.tab}
                href={t.href}
                onClick={() => {
                  haptics.tap();
                }}
              >
                <IonIcon icon={t.icon} aria-hidden="true" />
                <IonLabel>{t.label}</IonLabel>
                {t.tab === 'chat' && unreadCount > 0 && (
                  <IonBadge color="primary" aria-label={`${unreadCount} mensajes sin leer`}>
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </IonBadge>
                )}
              </IonTabButton>
            ))}
          </IonTabBar>
        </IonTabs>
        <LoveBurst />
      </CallProvider>
    </PresenceProvider>
  );
}
