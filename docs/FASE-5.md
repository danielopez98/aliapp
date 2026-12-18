# Fase 5 — Modo sin conexión, pulido, Android y web

## Qué incluye

- **Modo sin conexión** (`src/lib/offline/`):
  - Almacenamiento local: **IndexedDB** en web y **SQLite** en Android
    (`@capacitor-community/sqlite`).
  - Se guardan en el dispositivo:
    - La caché de datos (14 días), así que la app abre con lo último que viste aunque no haya
      red.
    - La cola de cambios de listas, fechas, ánimo y recuerdos.
    - Los mensajes de chat sin enviar, incluidas las fotos.
  - Al volver la conexión, todo se envía solo y en orden. Los conflictos se resuelven por
    `updated_at` (ver Fase 3).
  - Aviso flotante "Sin conexión · N cambios pendientes". Con conexión solo aparece si el envío
    tarda más de 1,5 s.
  - Al cerrar sesión se borran todos los datos locales.
- **PWA** (`vite-plugin-pwa`, service worker propio en `src/sw.ts`):
  - Manifest con iconos normales y _maskable_.
  - Precarga de la app, que abre sin red.
  - Caché de las fotos privadas: la clave ignora el token de la URL firmada.
  - Push web y apertura de la pantalla correcta al tocar una notificación.
  - Aviso "Hay una versión nueva" y tarjeta "Instalar Aliapp" en Perfil.
- **Android** (`android/`, generado con `npx cap add android`):
  - Permisos `INTERNET`, `ACCESS_NETWORK_STATE`, `POST_NOTIFICATIONS` (Android 13+) y
    `VIBRATE`.
  - Canal de notificación `aliapp` con prioridad alta, icono monocromo y color de la marca.
  - `allowBackup=false`: la sesión no se copia a las copias de seguridad.
  - Iconos adaptativos y splash claro/oscuro, generados con `npm run icons` y
    `npm run android:assets`.
  - Firma de release desde `android/keystore.properties`, que git ignora.
  - Release con `minify` y `shrinkResources`.
- **Rendimiento:**
  - Pantallas secundarias cargadas bajo demanda (`React.lazy`).
  - Firebase va en un bloque aparte que solo se descarga al activar el push web.
  - Imágenes con `loading="lazy"`; consultas con índices.
- **Pulido:**
  - Textos en español de México ("ustedes").
  - Visor de fotos siempre oscuro y legible.
  - Etiquetas accesibles en todos los botones de icono; respeta `prefers-reduced-motion`.

## Validación hecha

| Comprobación                                         | Resultado                                                                                 |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `npm run test:db` (63 casos SQL/RLS)                 | ✅                                                                                        |
| `tsc` estricto + ESLint `strictTypeChecked`          | ✅ sin errores                                                                            |
| `npm run build` con service worker (47 archivos)     | ✅                                                                                        |
| E2E fases 3-4 contra el proyecto real (31 checks)    | ✅                                                                                        |
| Latencia de un dispositivo al otro (régimen estable) | ✅ mediana 218 ms, máx. 554 ms                                                            |
| Revisión en el navegador con dos cuentas             | ✅ listas, ánimo, fechas, "Pienso en ti", recuerdos (1,8 MB → 13 KB) y aviso sin conexión |

## Checklist

- [x] Cola sin conexión persistente que sincroniza al reconectar.
- [x] PWA instalable con service worker, manifest e iconos.
- [x] Proyecto Android con permisos, push, icono y splash.
- [x] Configuración de despliegue para Vercel (`vercel.json`) y Netlify (`netlify.toml`).
- [ ] APK/AAB firmado: generar tu keystore (README, sección 8).
- [ ] Desplegar la web y añadir su URL en Supabase Auth (README, sección 9).
