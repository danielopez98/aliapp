# Estructura del proyecto

```
AplicacionNovios/
├─ index.html                 Documento raíz (viewport, theme-color, iconos, idioma es)
├─ vite.config.ts             Vite + alias "@" → src, chunks y PWA (vite-plugin-pwa, injectManifest)
├─ capacitor.config.ts        Configuración nativa (appId com.aliapp.app, splash, push)
├─ eslint.config.js           ESLint plano con typescript-eslint strictTypeChecked + Prettier
├─ tsconfig*.json             TypeScript estricto (noUncheckedIndexedAccess, etc.)
├─ vercel.json / netlify.toml Despliegue web: reescritura SPA, caché y cabeceras de seguridad
├─ .env.example               Plantilla de variables (la real, .env, no se versiona)
├─ public/                    favicon e iconos PWA (public/icons, generados)
├─ assets/                    Fuentes de icono y splash para Android (generadas)
├─ scripts/generate-icons.mjs Genera public/icons y assets/ desde el logo (sharp)
├─ android/                   Proyecto nativo (Capacitor): manifest, icono de notificación, firma
├─ supabase/
│  ├─ config.jsonc            Configuración de Auth y de las funciones (verify_jwt)
│  ├─ migrations/             SQL versionado, una migración por fase (0100 → 0400)
│  ├─ functions/
│  │  ├─ _shared/             admin.ts (cliente de servicio, secreto) y fcm.ts (FCM HTTP v1)
│  │  ├─ push-dispatch/       Push de mensajes, "Pienso en ti" y recuerdos (lo llama un trigger)
│  │  └─ date-reminders/      Recordatorios de fechas (lo llama pg_cron cada hora)
│  └─ tests/                  Pruebas SQL/RLS con PGlite (npm run test:db)
├─ docs/                      Guías por fase, prueba con dos dispositivos y este documento
└─ src/
   ├─ main.tsx                Arranque: CSS de Ionic, tema, PWA, persistencia offline, render
   ├─ App.tsx                 Proveedores (Query persistida, Auth, IonApp) + pantalla de config
   ├─ sw.ts                   Service worker: precarga, caché de fotos, push web y clics
   ├─ lib/                    Infraestructura sin UI
   │  ├─ env.ts               Variables de entorno validadas con Zod (Supabase, Firebase)
   │  ├─ supabase.ts          Cliente único (sesión persistente; Preferences en Android)
   │  ├─ errors.ts            AppError + traducción de errores y códigos RPC a español
   │  ├─ queryClient.ts       TanStack Query con reintentos y avisos centralizados
   │  ├─ realtime.ts          Canales postgres_changes con reconexión y resincronización
   │  ├─ storage.ts           Subida, borrado y URLs firmadas (agrupadas en lote y cacheadas)
   │  ├─ image.ts             Compresión de imágenes en el dispositivo (WebP/JPEG)
   │  ├─ sync/                Motor de sincronización: tablas (Zod), caché optimista, outbox,
   │  │                       canal Realtime por pareja; conflictos por updated_at
   │  ├─ offline/             kv.ts (IndexedDB en web, SQLite en Android) y persist.ts
   │  │                       (caché de Query, outbox y mensajes pendientes)
   │  ├─ haptics.ts           Vibración háptica (solo Android)
   │  ├─ share.ts / dates.ts  Compartir/copiar y utilidades de fechas
   │  └─ platform.ts          Detección nativo/web
   ├─ stores/uiStore.ts       Zustand: tema y cola de avisos (estado de UI)
   ├─ hooks/                  Hooks transversales (formularios, ciclo de vida, tema, useOnline)
   ├─ components/             Reutilizables (Avatar, FormInput, estados, ImageViewer, OfflineBanner)
   ├─ theme/                  Paleta clara/oscura (WCAG AA) y estilos globales
   ├─ routes/                 AppRouter (auth → vinculación → pestañas) y TabsLayout (5 pestañas)
   └─ features/               Un módulo por funcionalidad
      ├─ auth/                api, schemas, store de sesión, AuthProvider, páginas
      ├─ couple/              Vinculación, realtime de la pareja, contexto, zona horaria
      ├─ chat/                Mensajes, envío optimista y pendientes, presencia, burbujas
      ├─ lists/               Listas y elementos (sincronizados)
      ├─ dates/               Fechas importantes, cuenta regresiva
      ├─ moods/               Ánimo diario e historial semanal
      ├─ thinking/            "Pienso en ti": envío, historial y animación al recibirlo
      ├─ memories/            Álbum: subida comprimida, galería y visor
      ├─ push/                Permisos y registro del token (FCM nativo / web) y navegación
      ├─ pwa/                 Registro del service worker, aviso de versión e instalación
      ├─ profile/             Perfil, avatar y ajustes
      └─ home/                Pantalla de inicio
```

## Convenciones por módulo (`src/features/<módulo>/`)

| Archivo       | Responsabilidad                                                                 |
| ------------- | ------------------------------------------------------------------------------- |
| `schemas.ts`  | Esquemas Zod de filas del backend y de formularios + tipos inferidos            |
| `api.ts`      | Única capa que habla con Supabase; valida respuestas con Zod y lanza `AppError` |
| `hooks.ts`    | Hooks de TanStack Query (queries, mutaciones) y suscripciones Realtime          |
| `pages/`      | Pantallas Ionic (`IonPage`) con estados de carga, vacío y error                 |
| `components/` | Componentes propios del módulo                                                  |

Flujo de datos: **Página → hook → api / motor de sync → Supabase**. Las páginas nunca llaman a
Supabase directamente. Los cambios remotos llegan por Realtime y actualizan la caché de Query;
los propios se escriben primero en la caché y en la cola (outbox), y se envían en orden.
