# Guía de prueba con dos dispositivos

Esta guía usa **dos personas reales** (o tú con dos dispositivos):

- **Dispositivo A:** un teléfono Android con la APK instalada.
- **Dispositivo B:** un navegador, idealmente la PWA instalada en otro teléfono o computadora.

Marca cada paso. "≤ 1 s" significa que el cambio debe verse en el otro dispositivo casi al
instante, sin recargar.

## 0. Preparación

1. Dispositivo A: instala la APK (README, sección 8). Para probar sin firmar:
   `npm run android:sync` y luego **Run** en Android Studio con el teléfono conectado por USB.
2. Dispositivo B: abre la web desplegada (README, sección 9) o la URL "Network" de
   `npm run dev`. Para instalarla como PWA: menú del navegador → **Instalar app** o
   **Añadir a pantalla de inicio**.
3. Si ya configuraste Firebase: en ambos, **Perfil → Notificaciones → Activar** y acepta el
   permiso.

## 1. Registro y vinculación

| #   | Acción                                                       | Resultado esperado                                                  |
| --- | ------------------------------------------------------------ | ------------------------------------------------------------------- |
| 1.1 | A y B se registran con correos distintos                     | Ambos ven la pantalla "Su espacio privado"                          |
| 1.2 | A pulsa **Crear nuestro espacio**                            | Aparece un código de 6 caracteres y "caduca en 24 h"                |
| 1.3 | B escribe un código inventado                                | "Ese código no existe o ya fue usado"                               |
| 1.4 | B escribe el código de A                                     | **Los dos** entran a las pestañas a la vez, sin recargar            |
| 1.5 | Una 3.ª cuenta intenta canjear un código nuevo de esa pareja | No es posible: la pareja está completa (máximo 2)                   |
| 1.6 | Cierra y vuelve a abrir la app en A                          | La sesión sigue iniciada                                            |
| 1.7 | **Perfil**: cambia foto, nombre y apodo en A                 | B ve el nuevo nombre y la nueva foto en Inicio y en el chat (≤ 1 s) |

## 2. Chat

| #   | Acción                                       | Resultado esperado                                                        |
| --- | -------------------------------------------- | ------------------------------------------------------------------------- |
| 2.1 | A escribe sin enviar                         | B ve "escribiendo…" en la cabecera                                        |
| 2.2 | A envía un texto                             | Aparece en B (≤ 1 s). En A: ✓, luego ✓✓ (entregado) y ✓✓ de color (leído) |
| 2.3 | B está en otra pestaña cuando A escribe      | Contador rojo en la pestaña Chat de B; ✓✓ entregado en A                  |
| 2.4 | A envía una foto                             | B la ve; al tocarla se abre a pantalla completa                           |
| 2.5 | B cierra la app                              | A ve "últ. vez hoy a las…"; al volver B, "en línea"                       |
| 2.6 | Envía más de 30 mensajes y sube hasta arriba | Se cargan los anteriores sin saltos                                       |

## 3. Listas

| #   | Acción                                          | Resultado esperado                                        |
| --- | ----------------------------------------------- | --------------------------------------------------------- |
| 3.1 | A crea la lista "Súper" (tipo Compras)          | Aparece en B (≤ 1 s)                                      |
| 3.2 | B añade 3 elementos                             | A los ve aparecer uno a uno                               |
| 3.3 | A marca uno como hecho                          | En B pasa a "Completados" y el progreso se actualiza      |
| 3.4 | B reordena arrastrando (icono ≡ y arrastrar)    | A ve el nuevo orden                                       |
| 3.5 | A desliza un elemento a la izquierda → Eliminar | Desaparece en B                                           |
| 3.6 | B borra la lista (menú ⋮)                       | Desaparece en A; si A la tenía abierta, vuelve a "Listas" |

## 4. Fechas importantes

| #   | Acción                                                                        | Resultado esperado                                                                                       |
| --- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 4.1 | A: Inicio → tarjeta de fechas → **+** "Aniversario", anual, aviso 1 día antes | B ve la cuenta regresiva en Inicio (≤ 1 s)                                                               |
| 4.2 | B edita el título                                                             | A ve el cambio                                                                                           |
| 4.3 | Antes de las 9:00, crea una fecha para **mañana** con aviso "1 día antes"     | Hoy, poco después de las 9:00 (hora local), los dos reciben el push del recordatorio (requiere Firebase) |

## 5. Ánimo

| #   | Acción                                       | Resultado esperado                                |
| --- | -------------------------------------------- | ------------------------------------------------- |
| 5.1 | A toca su ánimo, elige 🥰 y escribe una nota | B lo ve en Inicio con la nota (≤ 1 s)             |
| 5.2 | A lo cambia a 😴                             | B ve el cambio                                    |
| 5.3 | B intenta tocar el ánimo de A                | No se puede: cada uno solo edita el suyo          |
| 5.4 | Inicio → **Semana**                          | Tabla de 7 días con los emojis de los dos y notas |

## 6. "Pienso en ti"

| #   | Acción                                          | Resultado esperado                                                             |
| --- | ----------------------------------------------- | ------------------------------------------------------------------------------ |
| 6.1 | B con la app **abierta**; A pulsa **Enviar a…** | B ve un corazón grande, vibra (Android) y "A pensó en ti hoy a las…"           |
| 6.2 | B con la app **cerrada**; A pulsa de nuevo      | B recibe la notificación "💗 A está pensando en ti"; al tocarla se abre Inicio |
| 6.3 | A pulsa dos veces muy seguido                   | La segunda vez: "Más despacio 💕…" (máximo 1 cada 5 s)                         |
| 6.4 | **Historial**                                   | Lista de los dos con hora                                                      |

## 7. Recuerdos

| #   | Acción                                                           | Resultado esperado                                                 |
| --- | ---------------------------------------------------------------- | ------------------------------------------------------------------ |
| 7.1 | A: Recuerdos → **+** → Elegir foto (de la galería o la cámara)   | Vista previa y fecha sugerida (la de la foto)                      |
| 7.2 | Añade una descripción y pulsa **Guardar**                        | B la ve en la galería (≤ 1 s) y recibe el push "📸 Nuevo recuerdo" |
| 7.3 | B la abre                                                        | Foto completa, fecha, "subido por A" y la descripción              |
| 7.4 | B → ⋯ → Editar descripción                                       | A ve el cambio                                                     |
| 7.5 | Copia la URL de la imagen y ábrela en otro navegador 2 h después | Ya no funciona: las URLs firmadas caducan en 1 h                   |

## 8. Notificaciones push (requiere Firebase)

| #   | Acción                                    | Resultado esperado                                     |
| --- | ----------------------------------------- | ------------------------------------------------------ |
| 8.1 | A cierra la app y B le escribe un mensaje | A recibe la notificación con el nombre de B y el texto |
| 8.2 | Toca la notificación                      | Se abre el Chat                                        |
| 8.3 | A cierra sesión y B vuelve a escribir     | A **no** recibe nada (el dispositivo se desvinculó)    |

## 9. Modo sin conexión y conflictos

| #   | Acción                                                                                                                     | Resultado esperado                                                                 |
| --- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 9.1 | A activa el **modo avión**                                                                                                 | Aviso "Sin conexión"; la app sigue mostrando todo                                  |
| 9.2 | Sin red, A añade 2 elementos a una lista y envía un mensaje                                                                | Se ven al instante; el aviso muestra "3 cambios pendientes"; el mensaje sale con ⏱ |
| 9.3 | A **cierra la app por completo** y la vuelve a abrir, aún sin red                                                          | Siguen ahí los elementos y el mensaje pendientes                                   |
| 9.4 | A quita el modo avión                                                                                                      | Todo se envía solo; B lo recibe                                                    |
| 9.5 | Conflicto: A en modo avión cambia el texto de un elemento a "X". Después B (con red) lo cambia a "Y". A vuelve a tener red | Queda **"Y"** en los dos: gana el cambio más reciente                              |

## 10. Plataforma

| #    | Acción                                  | Resultado esperado                       |
| ---- | --------------------------------------- | ---------------------------------------- |
| 10.1 | Android: abre la app en frío            | Splash con el corazón y Inicio en < 3 s  |
| 10.2 | Android: tema oscuro del sistema        | Colores oscuros, barra de estado legible |
| 10.3 | Web: Perfil → Apariencia → Claro/Oscuro | Cambia al instante y se recuerda         |
| 10.4 | Web desplegada: recarga sin red (PWA)   | La app abre igual (service worker)       |

## 11. Ubicación en tiempo real

| #    | Acción                                                                                   | Resultado esperado                                                                |
| ---- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| 11.1 | A: Inicio → tarjeta de ubicación → activa **Compartir mi ubicación** y acepta el permiso | Aparece la notificación fija "Compartiendo tu ubicación"                          |
| 11.2 | B abre Inicio                                                                            | La tarjeta dice "Ver dónde está A · En vivo"; en el mapa aparece el marcador de A |
| 11.3 | B también activa compartir                                                               | Los dos ven "a X km" y los dos marcadores                                         |
| 11.4 | A camina unos 50 m con la app cerrada y la pantalla bloqueada                            | En unos segundos el marcador de A se mueve en el teléfono de B                    |
| 11.5 | B toca **Cómo llegar**                                                                   | Se abre Google Maps con la ruta hasta A                                           |
| 11.6 | A desactiva compartir                                                                    | Desaparece la notificación; B ve "A no está compartiendo su ubicación"            |
| 11.7 | A niega el permiso de ubicación                                                          | Mensaje "Aliapp no tiene permiso…" y botón **Abrir ajustes**                      |

> Si el teléfono tiene "ahorro de batería" agresivo (Xiaomi, Huawei, Samsung), pon Aliapp en
> **Sin restricciones** en Ajustes → Batería para que no se detenga en segundo plano.

## 12. Mensajes de voz y notificaciones tipo WhatsApp

| #    | Acción                                                                        | Resultado esperado                                                                       |
| ---- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| 12.1 | A abre el Chat (sin escribir nada) y toca el **micrófono**; acepta el permiso | Barra roja "Grabando…" con el tiempo                                                     |
| 12.2 | A habla unos segundos y **suelta** el dedo                                    | Aparece la burbuja con ▶, la duración y 1x                                               |
| 12.3 | A graba y **desliza a la izquierda**                                          | No se envía nada                                                                         |
| 12.4 | B toca ▶ en el audio; luego cambia a 1.5x                                     | Se oye; la barra avanza; la velocidad cambia                                             |
| 12.5 | B **cierra Aliapp** (o bloquea el teléfono). A envía un texto y un audio      | A B le llegan dos notificaciones: "A: texto" y "A: 🎤 Mensaje de voz (0:05)", con sonido |
| 12.6 | B tiene Aliapp abierta en Inicio. A envía un mensaje                          | Arriba aparece "💬 A: …" y el contador de la pestaña Chat sube                           |

## 13. Videollamada

| #     | Acción                                                             | Resultado esperado                                                      |
| ----- | ------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| 13.1  | A abre el Chat y toca la **cámara** (arriba a la derecha)          | Pide permiso de cámara/micrófono; pantalla "Llamando…" con timbre       |
| 13.2  | B (con Aliapp cerrada) recibe "📹 A te está videollamando"         | Al tocarla se abre Aliapp con **Contestar / Rechazar**                  |
| 13.3  | B toca **Contestar**                                               | Ambos se ven y se oyen; corre el contador                               |
| 13.4  | Prueben silenciar, apagar cámara y **voltear cámara**              | El otro deja de oír / ver, o ve la cámara trasera                       |
| 13.5  | Uno toca **Colgar**                                                | A los dos se les cierra y aparece "Llamada finalizada"                  |
| 13.6  | A llama y B toca **Rechazar** / B no contesta en 45 s              | A ve "Llamada rechazada" / "No contestó"                                |
| 13.7  | En la llamada, toca **⌄** (arriba a la izquierda) o el botón atrás | La llamada queda en un cuadrito movible; puedes usar el resto de la app |
| 13.8  | Toca el cuadrito                                                   | Vuelve a pantalla completa                                              |
| 13.9  | En la llamada, sal a la pantalla de inicio del teléfono            | La llamada sigue en una ventanita flotante sobre las demás apps         |
| 13.10 | Cierra esa ventanita (la X)                                        | La llamada se cuelga                                                    |
