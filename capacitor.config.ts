import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.aliapp.app',
  appName: 'Aliapp',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    // Evita que Android detenga la ubicación tras 5 min en segundo plano.
    useLegacyBridge: true,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 3000,
      launchAutoHide: false,
      backgroundColor: '#FFF6F3',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
  },
};

export default config;
