import { Capacitor } from '@capacitor/core';

/** true cuando la app corre dentro del contenedor nativo de Android. */
export const isNative = Capacitor.isNativePlatform();

export const platform = Capacitor.getPlatform();
