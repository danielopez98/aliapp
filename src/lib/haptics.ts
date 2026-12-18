import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { isNative } from './platform';

/** Retroalimentación háptica: solo en Android, silenciosa si falla. */
export const haptics = {
  tap(): void {
    if (!isNative) return;
    void Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined);
  },
  success(): void {
    if (!isNative) return;
    void Haptics.notification({ type: NotificationType.Success }).catch(() => undefined);
  },
  error(): void {
    if (!isNative) return;
    void Haptics.notification({ type: NotificationType.Error }).catch(() => undefined);
  },
  heavy(): void {
    if (!isNative) return;
    void Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => undefined);
  },
};
