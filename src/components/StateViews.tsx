import { IonButton, IonIcon, IonSkeletonText } from '@ionic/react';
import { cloudOfflineOutline, refreshOutline } from 'ionicons/icons';
import type { ReactNode } from 'react';
import { toAppError } from '@/lib/errors';

interface EmptyStateProps {
  icon: string;
  title: string;
  description?: string;
  action?: ReactNode;
}

/** Estado vacío reutilizable para listas y pantallas sin datos. */
export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="state-view" role="status">
      <IonIcon icon={icon} className="state-view__icon" aria-hidden="true" />
      <h2 className="state-view__title">{title}</h2>
      {description && <p className="state-view__text">{description}</p>}
      {action}
    </div>
  );
}

interface ErrorStateProps {
  error: unknown;
  onRetry?: () => void;
  title?: string;
}

/** Estado de error con reintento. */
export function ErrorState({ error, onRetry, title = 'No pudimos cargar esto' }: ErrorStateProps) {
  const appError = toAppError(error);
  return (
    <div className="state-view" role="alert">
      <IonIcon icon={cloudOfflineOutline} className="state-view__icon" aria-hidden="true" />
      <h2 className="state-view__title">{title}</h2>
      <p className="state-view__text">{appError.message}</p>
      {onRetry && (
        <IonButton fill="outline" onClick={onRetry}>
          <IonIcon slot="start" icon={refreshOutline} aria-hidden="true" />
          Reintentar
        </IonButton>
      )}
    </div>
  );
}

/** Bloque esqueleto genérico (tarjeta con líneas). */
export function SkeletonCard({ lines = 3, avatar = false }: { lines?: number; avatar?: boolean }) {
  return (
    <div className="card skeleton-card" aria-hidden="true">
      {avatar && <IonSkeletonText animated className="skeleton-avatar" />}
      <div className="skeleton-lines">
        {Array.from({ length: lines }, (_, i) => (
          <IonSkeletonText key={i} animated style={{ width: `${90 - i * 18}%` }} />
        ))}
      </div>
    </div>
  );
}

/** Pantalla completa de carga con la marca. */
export function FullScreenLoader({ label = 'Cargando…' }: { label?: string }) {
  return (
    <div className="fullscreen-loader" role="status" aria-live="polite">
      <div className="heart-pulse" aria-hidden="true" />
      <span className="visually-hidden">{label}</span>
    </div>
  );
}
