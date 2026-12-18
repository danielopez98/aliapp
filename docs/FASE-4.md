# Fase 4 — Recuerdos, "Pienso en ti" y notificaciones push

## Qué incluye

- **SQL** (`supabase/migrations/20261207000400_fase4_recuerdos_push.sql`, ya aplicada):
  - `thinking_of_you`: historial. Como mucho 1 cada 5 s por persona, y no se puede editar ni
    borrar.
  - `memories` y el bucket **privado** `memories`. Las rutas de los archivos deben estar en la
    carpeta de la pareja.
  - `push_tokens`: solo se escribe mediante RPC, y cada persona ve solo los suyos.
  - `couples.timezone`: zona horaria de la pareja, que la app detecta y guarda sola.
  - `reminder_log`: evita enviar dos veces el mismo recordatorio.
  - Triggers con **pg_net** y una tarea **pg_cron** que corre cada hora.
- **Cómo viaja una notificación:**

  ```
  INSERT en messages / thinking_of_you / memories
     └─ trigger dispatch_push() ── pg_net ──▶ Edge Function push-dispatch
                                                  └─ FCM HTTP v1 ──▶ Android (nativo)
                                                                └──▶ Navegador (service worker)
  pg_cron (cada hora, minuto 5) ──▶ Edge Function date-reminders
         └─ claim_due_reminders(): recordatorios de las 9:00 locales, una sola vez
  ```

  - La URL de las funciones y el secreto compartido se guardan en **Supabase Vault**, no en el
    repositorio.
  - Las funciones rechazan cualquier llamada sin el secreto (responden 401).
  - Las credenciales de Firebase (cuenta de servicio) son un secreto de las Edge Functions.
  - Los tokens que FCM declara caducados se borran solos.
  - Si Firebase aún no está configurado, todo funciona igual, solo que sin push.

- **"Pienso en ti"** (Inicio):
  - Un botón envía un push instantáneo a tu pareja.
  - Si tu pareja tiene la app abierta, ve un corazón a pantalla completa y nota una vibración
    fuerte, aunque no tenga push.
  - Muestra cuándo pensó en ti por última vez y cuántas veces hoy.
  - "Historial" muestra los últimos 100 de los dos.
- **Recuerdos** (pestaña Recuerdos):
  - Galería por meses con miniaturas que se cargan al hacer scroll, con URLs firmadas pedidas
    en lote.
  - Subir una foto: se comprime en el dispositivo (máx. 2048 px más una miniatura de 480 px,
    en WebP o JPEG y sin GPS) y se le añade descripción y fecha (sugiere la de la foto).
  - Visor a pantalla completa con fecha, autor y descripción.
  - Opciones para editar o eliminar (con confirmación).
- **Notificaciones** (Perfil → Notificaciones):
  - El botón "Activar notificaciones" pide permiso y registra el dispositivo.
  - Al tocar una notificación se abre la pantalla correspondiente: chat, inicio, recuerdos o
    fechas.
  - Al cerrar sesión, el dispositivo deja de recibir los avisos de esa cuenta.
- **Edge Functions** (`supabase/functions/`):
  - `push-dispatch`: mensajes, "Pienso en ti" y recuerdos.
  - `date-reminders`: recordatorios de fechas.
  - `_shared/fcm.ts`: JWT de la cuenta de servicio, firmado con `jose`, y API HTTP v1.

## Estado en el proyecto `aliapp`

Ya está hecho:

- Migración aplicada; pg_net y pg_cron activos; tarea `aliapp-date-reminders` programada.
- Funciones desplegadas, con su secreto y su URL en Vault.
- Comprobado que la base de datos llama a `push-dispatch` (responde `200 {"sent":0}`).

**Falta solo Firebase** (requiere tu cuenta de Google). Ver el README, sección
_Notificaciones push (Firebase)_.

## Cómo probarla

### A. Automático

```powershell
npm run test:db
```

Incluye 15 casos de esta fase:

- Límite de ráfaga de "Pienso en ti".
- Inmutabilidad del historial.
- Rutas de los archivos dentro de la carpeta de la pareja.
- Aislamiento del Storage.
- Tokens push solo mediante RPC, reasignación del token y baja.
- Zona horaria válida.
- 29 de febrero.
- Recordatorios a las 9:00 locales sin duplicados.
- Los recordatorios no se pueden invocar como usuario.

### B. Manual con dos dispositivos

Sigue [PRUEBAS-DOS-DISPOSITIVOS.md](PRUEBAS-DOS-DISPOSITIVOS.md), secciones 6 a 8.

## Checklist

- [x] "Pienso en ti" con historial, aviso en la app en tiempo real y push al otro dispositivo.
- [x] Álbum privado: compresión previa, descripción, fecha, galería y visor.
- [x] Push desde el servidor (Edge Function) en Android (FCM nativo) y web (service worker).
- [x] Recordatorios programados: el mismo día, 1 día antes y 1 semana antes, a las 9:00 locales.
- [ ] Configurar Firebase (paso del usuario) y probar el push real en ambos dispositivos.
