# Aliapp 💗

Aplicación privada para una pareja (exactamente 2 personas), para **Android** y **web (PWA)**.
Construida con Ionic + React + TypeScript (estricto) + Vite, Capacitor y Supabase (Postgres,
Auth, Realtime, Storage, Edge Functions). Push con Firebase Cloud Messaging.

> **Estado:** las 5 fases están completas y desplegadas en el proyecto Supabase `aliapp`.
> Lo único pendiente depende de tu cuenta: **configurar Firebase** (sección 6) para recibir
> push, **generar tu keystore** (sección 8) y **publicar la web** (sección 9).

**Funciones:** registro e inicio de sesión · vinculación con código de 6 caracteres (24 h) ·
chat en tiempo real con fotos, **mensajes de voz**, **videollamadas**, "escribiendo…" y leído · listas compartidas · fechas importantes
con cuenta regresiva y recordatorios · botón "Pienso en ti" con push e historial · álbum privado
de recuerdos · ánimo diario con historial semanal · **ubicación en tiempo real** (mapa, distancia,
"cómo llegar"; en Android también con la app cerrada) · modo sin conexión · tema claro/oscuro.

---

## Índice

1. [Requisitos](#1-requisitos)
2. [Supabase: proyecto y base de datos](#2-supabase-proyecto-y-base-de-datos)
3. [Supabase: Edge Functions, Vault y tareas programadas](#3-supabase-edge-functions-vault-y-tareas-programadas)
4. [Variables de entorno](#4-variables-de-entorno)
5. [Ejecutar en local](#5-ejecutar-en-local)
6. [Notificaciones push (Firebase)](#6-notificaciones-push-firebase)
7. [Android en modo desarrollo](#7-android-en-modo-desarrollo)
8. [APK / AAB firmado](#8-apk--aab-firmado)
9. [Desplegar la web (Vercel o Netlify)](#9-desplegar-la-web-vercel-o-netlify)
10. [Pruebas](#10-pruebas)
11. [Estructura y guías](#11-estructura-y-guías)
12. [Seguridad](#12-seguridad)

---

## 1. Requisitos

| Herramienta                   | Versión probada                |
| ----------------------------- | ------------------------------ |
| Node.js                       | 24.x (mínimo 20.19)            |
| npm                           | 11.x                           |
| Cuenta de Supabase            | el plan gratuito es suficiente |
| Cuenta de Google (Firebase)   | gratuita (plan Spark)          |
| Java JDK (solo Android)       | 21                             |
| Android Studio (solo Android) | última estable, con SDK 37     |

## 2. Supabase: proyecto y base de datos

> **Ya está hecho** en el proyecto `aliapp` (ref `dwgptnojimgnnyodajuk`, región us-east-1).
> Estos pasos sirven para recrearlo desde cero.

1. <https://supabase.com/dashboard> → **New project**. Elige una región cercana (menos latencia)
   y guarda la contraseña de la base de datos.
2. Vincula la CLI y aplica las migraciones de `supabase/migrations/`:
   ```powershell
   npx supabase login
   ```
   ```powershell
   npx supabase link --project-ref TU_PROJECT_REF
   ```
   ```powershell
   npx supabase db push --remote
   ```
   Alternativa sin CLI: pega cada archivo, en orden, en **SQL Editor → New query → Run**.
3. **Database → Extensions**: comprueba que `pg_net`, `pg_cron` y `supabase_vault` están
   activas. La migración de la Fase 4 las activa si el proyecto las ofrece.
4. Aplica la configuración de Auth del repositorio (contraseña mínima, URLs, etc.):
   ```powershell
   npx supabase config push --remote
   ```
5. **Auth → URL Configuration**: _Site URL_ `http://localhost:5173` en desarrollo; añade en
   _Redirect URLs_ `http://localhost:5173/**` y, al desplegar, tu dominio (sección 9).
6. **Project Settings → API**: copia la **Project URL** y la clave **anon / publishable**.
   ⚠️ Nunca pongas la clave `service_role` en la app ni en `.env` del cliente.

Las migraciones crean tablas, índices, RLS, triggers, funciones RPC, los buckets **privados**
`avatars` y `memories` con sus políticas, y publican las tablas en Realtime.

**Correo (SMTP propio con Brevo, ya configurado):** los correos de Auth salen por
`smtp-relay.brevo.com` (plan gratuito, 300 al día) con tu Gmail verificado como remitente.
La recuperación de contraseña envía un **código de 6 dígitos** (`supabase/templates/recovery.html`).
Los datos viven en `supabase/.env`, que git ignora:

```
BREVO_SMTP_USER=tu-login@smtp-brevo.com
BREVO_SMTP_KEY=xsmtpsib-...
SMTP_ADMIN_EMAIL=tu-correo-verificado@gmail.com
```

Para aplicar cambios de `config.jsonc` (carga esas variables primero):

```bash
set -a && . supabase/.env && set +a && npx supabase@3.5.0 config push --remote --yes
```

Para cambiar la clave: Brevo → SMTP y API → Generar clave SMTP, actualiza `BREVO_SMTP_KEY`,
vuelve a ejecutar el comando y borra la clave vieja en Brevo. La confirmación de correo al
registrarse sigue desactivada (`enable_confirmations`).

## 3. Supabase: Edge Functions, Vault y tareas programadas

> **Ya está hecho** en `aliapp`: funciones desplegadas, secreto compartido creado y guardado
> en Vault, tarea `aliapp-date-reminders` programada. Solo falta `FCM_SERVICE_ACCOUNT`
> (sección 6).

1. Genera un secreto aleatorio y guárdalo en `.env` como `PUSH_DISPATCH_SECRET` (sin prefijo
   `VITE_`, así nunca llega al cliente):
   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
2. Súbelo como secreto de las funciones:
   ```powershell
   npx supabase secrets set PUSH_DISPATCH_SECRET=EL_SECRETO --yes
   ```
3. Despliega las funciones (`verify_jwt` está desactivado en `config.jsonc` porque las llama la
   base de datos, que se autentica con el secreto):
   ```powershell
   npx supabase functions deploy push-dispatch --use-api --no-verify-jwt --yes
   ```
   ```powershell
   npx supabase functions deploy date-reminders --use-api --no-verify-jwt --yes
   ```
4. Guarda en **Vault** las URLs y el secreto para que los triggers y `pg_cron` puedan llamar a
   las funciones. En **SQL Editor**, sustituyendo los valores:
   ```sql
   select vault.create_secret('https://TU_REF.supabase.co/functions/v1/push-dispatch', 'push_dispatch_url');
   select vault.create_secret('https://TU_REF.supabase.co/functions/v1/date-reminders', 'date_reminders_url');
   select vault.create_secret('EL_SECRETO', 'push_dispatch_secret');
   ```
   Si faltan, la app funciona igual pero sin push.
5. Comprueba la tarea programada (cada hora, en el minuto 5):
   ```sql
   select jobname, schedule from cron.job;
   ```

## 4. Variables de entorno

```powershell
Copy-Item .env.example .env
```

| Variable                            | Dónde se usa           | De dónde sale                                           |
| ----------------------------------- | ---------------------- | ------------------------------------------------------- |
| `VITE_SUPABASE_URL`                 | App                    | Supabase → Project Settings → API                       |
| `VITE_SUPABASE_ANON_KEY`            | App                    | Supabase → Project Settings → API (anon/publishable)    |
| `VITE_FIREBASE_API_KEY`             | App web (push)         | Firebase → app web (sección 6)                          |
| `VITE_FIREBASE_PROJECT_ID`          | App web (push)         | Firebase → app web                                      |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | App web (push)         | Firebase → app web                                      |
| `VITE_FIREBASE_APP_ID`              | App web (push)         | Firebase → app web                                      |
| `VITE_FIREBASE_VAPID_KEY`           | App web (push)         | Firebase → Cloud Messaging → Certificados push web      |
| `VITE_FIREBASE_ANDROID_ENABLED`     | App Android (push)     | `true` cuando exista `android/app/google-services.json` |
| `SUPABASE_DB_PASSWORD`              | Solo CLI local         | La contraseña del paso 2.1                              |
| `PUSH_DISPATCH_SECRET`              | Solo CLI local (copia) | Sección 3                                               |

- `.env` está en `.gitignore`. Solo las variables `VITE_*` llegan al navegador, y todas son
  públicas por diseño (la seguridad la da RLS).
- Si falta Supabase, la app muestra "Falta configurar Aliapp". Si falta Firebase, todo
  funciona salvo el push, y Perfil → Notificaciones lo indica.

## 5. Ejecutar en local

```powershell
npm install
```

```powershell
npm run dev
```

Abre <http://localhost:5173>. Para probar desde el móvil en la misma Wi‑Fi usa la URL
"Network" que imprime Vite. El service worker solo se activa en el build
(`npm run build` y luego `npm run preview`).

| Script                   | Qué hace                                                                     |
| ------------------------ | ---------------------------------------------------------------------------- |
| `npm run dev`            | Servidor de desarrollo                                                       |
| `npm run build`          | Comprobación de tipos y build de producción en `dist/` (con service worker)  |
| `npm run preview`        | Sirve `dist/` en local                                                       |
| `npm run typecheck`      | Solo TypeScript                                                              |
| `npm run lint`           | ESLint (`strictTypeChecked`)                                                 |
| `npm run format`         | Prettier                                                                     |
| `npm run test:db`        | 83 pruebas de SQL y RLS en un Postgres en memoria (PGlite), sin Docker       |
| `npm run icons`          | Regenera los iconos PWA (`public/icons`) y las fuentes de Android (`assets`) |
| `npm run android:assets` | Genera iconos adaptativos y splash de Android desde `assets/`                |
| `npm run android:sync`   | Build web y copia a `android/`                                               |
| `npm run android:open`   | Abre el proyecto en Android Studio                                           |

## 6. Notificaciones push (Firebase)

Firebase solo se usa para **entregar** las notificaciones. Las envía el servidor (Edge
Functions) con la API HTTP v1 de FCM.

1. <https://console.firebase.google.com> → **Agregar proyecto** (puedes desactivar Analytics).
2. **App Android:** ⚙ Configuración del proyecto → General → **Agregar app → Android**.
   - Nombre del paquete: `com.aliapp.app`.
   - Descarga **`google-services.json`** y cópialo en `android/app/` (git lo ignora).
   - En `.env`: `VITE_FIREBASE_ANDROID_ENABLED=true`.
3. **App web:** **Agregar app → Web** (sin Hosting). Copia de `firebaseConfig` los valores
   `apiKey`, `projectId`, `messagingSenderId` y `appId` a las variables `VITE_FIREBASE_*`.
4. **Clave VAPID:** Configuración → **Cloud Messaging** → _Certificados push web_ → **Generar
   par de claves**. Copia la clave pública a `VITE_FIREBASE_VAPID_KEY`.
5. **Cuenta de servicio** (para que el servidor envíe): Configuración → **Cuentas de servicio**
   → **Generar nueva clave privada**. Se descarga un JSON. **No lo guardes dentro del
   proyecto** (si lo haces, `.gitignore` ignora `*service-account*.json` y
   `*firebase-adminsdk*.json`). Súbelo como secreto: Supabase → **Edge Functions → Secrets →
   Add new secret**, nombre `FCM_SERVICE_ACCOUNT` y como valor **todo** el contenido del JSON.
   Después puedes borrar el JSON descargado.
6. Reinicia `npm run dev` (o vuelve a hacer build) y, en cada dispositivo,
   **Perfil → Notificaciones → Activar**.

Notificaciones que se envían: mensaje nuevo (si no tienes el chat abierto), "Pienso en ti",
recuerdo nuevo y recordatorios de fechas (el mismo día, 1 día o 1 semana antes, a las 9:00 de
la zona horaria de la pareja).

### Cambiar o reparar la llave de Firebase (FCM_SERVICE_ACCOUNT)

Si las notificaciones no llegan, la función `push-dispatch` responde con el motivo
(`no_account` = falta la llave o no es válida; `no_tokens` = el otro no activó las
notificaciones). Para guardar una llave nueva sin mostrarla en pantalla:

1. Firebase → ⚙️ Configuración del proyecto → **Cuentas de servicio** → **Generar nueva clave
   privada** (se descarga a _Descargas_).
2. `node scripts/set-fcm-secret.mjs` — valida que sea del proyecto `aliapp-1ad8a`, la guarda en
   Supabase y borra el archivo descargado.

### Videollamadas en datos móviles (opcional)

Las videollamadas van directo de teléfono a teléfono. En Wi-Fi casi siempre conectan; algunas
redes móviles bloquean la conexión directa. Para esos casos la función `call-ice` entrega un
servidor TURN:

- **ExpressTURN** (principal; gratis 1000 GB/mes): crea la cuenta en expressturn.com y corre
  `node scripts/set-expressturn.mjs` con el servidor, usuario y contraseña del panel (secreto
  `TURN_ICE_EXPRESS`). Metered queda de respaldo.
- **Metered, credencial fija** (gratis, sin tarjeta): en dashboard.metered.ca → TURN → Credentials,
  botón **Copy ICE servers configuration** y luego `node scripts/set-turn-from-clipboard.mjs`
  (secreto `TURN_ICE_SERVERS`).
- **Metered por API**: secretos `METERED_TURN_DOMAIN` y
  `METERED_TURN_API_KEY`. Crea la cuenta en dashboard.metered.ca, copia el dominio de tu app
  (`xxx.metered.live`) y la API Key, y corre `node scripts/set-turn-secret.mjs`.
- **Cloudflare** (US$0.05 por GB, pide tarjeta): secretos `CLOUDFLARE_TURN_KEY_ID` y
  `CLOUDFLARE_TURN_API_TOKEN`. Se usa solo si no está configurado Metered.

## 7. Android en modo desarrollo

1. Instala Android Studio y, en _SDK Manager_, la plataforma **Android 37** y las _Build Tools_.
2. Crea `android/local.properties` (git lo ignora) con la ruta del SDK, por ejemplo:
   ```
   sdk.dir=C\:/Users/TU_USUARIO/AppData/Local/Android/Sdk
   ```
3. Compila y copia la web:
   ```powershell
   npm run android:sync
   ```
4. Conecta el teléfono con la depuración USB activada y pulsa **Run** en Android Studio
   (`npm run android:open`), o desde la terminal:
   ```powershell
   cd android; .\gradlew.bat installDebug
   ```

Iconos y splash ya están generados. Si cambias el logo: `npm run icons` y luego
`npm run android:assets`.

## 8. APK / AAB firmado

1. **Crea tu keystore** (una sola vez; guárdalo fuera del repositorio y haz copia de seguridad,
   sin él no podrás publicar actualizaciones):
   ```powershell
   keytool -genkeypair -v -keystore android\aliapp-release.jks -alias aliapp -keyalg RSA -keysize 2048 -validity 10000
   ```
   `keytool` viene con el JDK (o en `C:\Program Files\Android\Android Studio\jbr\bin`).
2. Crea **`android/keystore.properties`** (git lo ignora, igual que `*.jks`):
   ```properties
   storeFile=../aliapp-release.jks
   storePassword=TU_CONTRASEÑA_DEL_ALMACÉN
   keyAlias=aliapp
   keyPassword=TU_CONTRASEÑA_DE_LA_CLAVE
   ```
   La ruta `storeFile` es relativa a `android/app/`.
3. Sube `versionCode` y `versionName` en `android/app/build.gradle` en cada publicación.
4. Compila la web y sincroniza:
   ```powershell
   npm run android:sync
   ```
5. Genera el paquete:
   ```powershell
   cd android; .\gradlew.bat bundleRelease
   ```
   ```powershell
   cd android; .\gradlew.bat assembleRelease
   ```
   | Tipo                               | Ruta                                                       |
   | ---------------------------------- | ---------------------------------------------------------- |
   | AAB (Google Play)                  | `android/app/build/outputs/bundle/release/app-release.aab` |
   | APK (instalar directo en el móvil) | `android/app/build/outputs/apk/release/app-release.apk`    |
6. Para instalar el APK: cópialo al teléfono y ábrelo (permite "instalar apps desconocidas"), o
   `adb install android\app\build\outputs\apk\release\app-release.apk`.

## 9. Desplegar la web (Vercel o Netlify)

Ambos ya están configurados: `vercel.json` / `netlify.toml` incluyen la reescritura SPA, sin
caché para `sw.js`, caché inmutable para `assets/` y cabeceras de seguridad.

**Vercel**

1. Sube el repositorio a GitHub (privado). `.env` no se sube.
2. <https://vercel.com/new> → importa el repositorio. Framework: **Vite** (se detecta solo).
3. _Environment Variables_: añade todas las `VITE_*` de tu `.env`.
4. **Deploy**.

**Netlify**

1. <https://app.netlify.com> → **Add new site → Import an existing project**.
2. Build command y carpeta ya vienen de `netlify.toml` (`npm run build`, `dist`).
3. _Site configuration → Environment variables_: añade las `VITE_*`.
4. **Deploy**.

**Después de desplegar**

1. Supabase → **Auth → URL Configuration**: pon tu dominio en _Site URL_ y añade
   `https://TU-DOMINIO/**` a _Redirect URLs_.
2. Firebase → Configuración → General → app web: no hace falta registrar el dominio, pero el
   sitio debe servirse por **HTTPS** (Vercel y Netlify lo hacen).
3. Abre la web en el móvil → menú → **Instalar app**.

## 10. Pruebas

- **Automáticas:** `npm run test:db` (SQL/RLS), `npm run typecheck`, `npm run lint`,
  `npm run build`.
- **Ubicación en tiempo real:** cada persona decide si comparte (Inicio → tarjeta de ubicación →
  "Compartir mi ubicación"); está apagado por defecto. Solo se guarda la **última** posición (sin
  historial) y solo la ve su pareja vinculada (RLS). Al pausar se borra. En Android sigue
  funcionando con la app cerrada gracias a un servicio en primer plano con notificación fija; en
  la web solo mientras la pestaña está abierta y con **https**. El mapa usa OpenStreetMap.
- **Manuales con dos dispositivos:** [docs/PRUEBAS-DOS-DISPOSITIVOS.md](docs/PRUEBAS-DOS-DISPOSITIVOS.md).

## 11. Estructura y guías

- [docs/ESTRUCTURA.md](docs/ESTRUCTURA.md): carpetas y convenciones.
- [Fase 1 — Base de datos, autenticación y vinculación](docs/FASE-1.md)
- [Fase 2 — Chat en tiempo real](docs/FASE-2.md)
- [Fase 3 — Listas, fechas importantes y ánimo](docs/FASE-3.md)
- [Fase 4 — Recuerdos, "Pienso en ti" y push](docs/FASE-4.md)
- [Fase 5 — Sin conexión, PWA y Android](docs/FASE-5.md)

## 12. Seguridad

- RLS activado en **todas** las tablas: solo los dos miembros de una pareja ven sus datos.
- Lógica sensible en el servidor: crear el espacio y canjear códigos (RPC `security definer`
  con bloqueo de filas, máximo 2 miembros y 10 intentos fallidos por hora), registro de tokens
  push, límite de "Pienso en ti", resolución de conflictos, recordatorios y envío de push.
- Storage privado (`avatars`, `memories`) con URLs firmadas de 1 hora; cada pareja solo puede
  escribir en su carpeta.
- Credenciales solo en variables de entorno: el cliente usa la clave pública anon; la clave de
  servicio, el secreto compartido y la cuenta de servicio de Firebase son secretos de las
  Edge Functions y de Vault, nunca del repositorio.
- Android: `allowBackup=false`; la sesión no sale del dispositivo.
