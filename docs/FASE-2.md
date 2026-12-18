# Fase 2 — Chat en tiempo real

## Qué incluye

- **SQL** (`supabase/migrations/20261206000200_fase2_chat.sql`, ya aplicada en el proyecto):
  `messages` (texto e imagen, `delivered_at`, `read_at`), `message_reads` (historial de
  lecturas), índices para paginación y no leídos, RLS (solo la pareja lee y escribe; nadie puede
  editar ni borrar ni falsificar confirmaciones), RPC `mark_messages_delivered` y
  `mark_messages_read`, bucket privado `chat-images` y políticas de **Realtime Authorization**
  para el canal privado `couple:<id>`.
- **Mensajes en tiempo real** con `postgres_changes`: lo que envía uno aparece al instante en el
  otro, sin recargar.
- **Envío optimista**: el mensaje aparece de inmediato con un reloj ⏱; si falla se reintenta
  solo a los 3 s y, si sigue fallando, muestra **Reintentar / Descartar**. Al volver la conexión
  se reintentan solos. El id lo genera el dispositivo, así que un reintento nunca duplica mensajes.
- **Confirmaciones**: ✓ enviado (en el servidor) · ✓✓ entregado (llegó al dispositivo de la
  pareja, aunque esté en otra pestaña) · ✓✓ en color = leído (la pareja tiene el chat abierto).
- **"escribiendo…"** (Broadcast) y **en línea / últ. vez** (Presence) en la cabecera, con punto
  verde en la foto. Solo cuenta como "en línea" si la app está en primer plano.
- **Imágenes**: se comprimen en el dispositivo (máx. 1600 px, WebP/JPEG, sin metadatos/GPS),
  se suben al bucket privado y se ven con URL firmada; toca una para verla a pantalla completa.
  Si hay texto escrito al adjuntar, se envía como pie de foto.
- **Historial paginado**: 30 mensajes por página; al subir se cargan los anteriores sin
  saltos de scroll. Separadores "Hoy", "Ayer", día de la semana o fecha.
- **Contador de no leídos** en la pestaña Chat.
- **Reconexión**: si se cae la conexión, los canales se recrean solos y, al volver, se
  recargan los mensajes perdidos y se confirman las entregas pendientes.

> La cola de envío vive en memoria en esta fase: si cierras la app con mensajes sin enviar,
> se pierden. La Fase 5 la guarda en IndexedDB/SQLite para el modo sin conexión completo.

## Cómo probarla

### A. Automático

```powershell
npm run test:db
```

13 casos nuevos: autor forzado por el servidor, ids duplicados, aislamiento entre parejas,
imagen fuera de la carpeta, prohibido editar/borrar/marcar a mano, entregado y leído,
historial de lecturas, Storage del chat y acceso al canal privado.

### B. Manual con dos dispositivos

Arranca `npm run dev`. Persona A en el ordenador (http://localhost:5173) y persona B en el
móvil con la URL "Network" (misma Wi‑Fi), ambos ya vinculados (Fase 1).

1. Los dos abren la pestaña **Chat**: ven "Su chat está vacío".
2. En la cabecera de A aparece B **en línea** con punto verde. B bloquea el móvil → en A pasa a
   "últ. vez hoy a las …" en pocos segundos.
3. B empieza a escribir → A ve **escribiendo…**; B borra el texto → desaparece.
4. A envía "Hola" → aparece al instante en A con ⏱ y luego ✓; en B aparece en < 1 s.
5. Con el chat de B abierto, el mensaje de A pasa a ✓✓ en color (leído).
6. B se va a **Inicio** y A envía otro mensaje → en A pasa a ✓✓ gris (entregado, no leído) y en
   B aparece el contador **1** sobre la pestaña Chat. B abre el chat → contador a 0 y en A ✓✓ en color.
7. A adjunta una foto (botón de imagen) → se ve al momento en A y llega a B. Tócala para
   verla completa.
8. Envía más de 30 mensajes, recarga y sube en el chat: se cargan los anteriores sin saltos.
9. **Sin conexión**: en A, DevTools → Network → _Offline_ y envía un mensaje → queda con ⚠ y
   **Reintentar**. Vuelve a _Online_ → se envía solo y llega a B.
10. Enter envía; Mayús+Enter hace salto de línea (en escritorio).

## Lista de verificación

- [ ] `npm run test:db`, `npm run lint` y `npm run build` correctos
- [ ] Un mensaje aparece en el otro dispositivo en menos de 1 segundo
- [ ] El mensaje propio aparece al instante (optimista) y luego muestra ✓
- [ ] ✓✓ gris cuando llega al otro dispositivo; ✓✓ en color al leerlo
- [ ] "escribiendo…" aparece y desaparece correctamente
- [ ] "en línea" y "últ. vez…" se actualizan al abrir/cerrar la app
- [ ] Las fotos se envían comprimidas, se ven en ambos y abren a pantalla completa
- [ ] El scroll infinito carga mensajes antiguos sin saltos
- [ ] El contador de no leídos de la pestaña Chat sube y baja correctamente
- [ ] Un mensaje enviado sin conexión se reintenta solo al reconectar, sin duplicados
- [ ] Estados de carga (esqueletos), vacío y error visibles en el chat
- [ ] Modo claro y oscuro legibles en las burbujas
