# Fase 1 — Base de datos, autenticación y vinculación de pareja

## Qué incluye

- **SQL** (`supabase/migrations/20261206000100_fase1_nucleo.sql`):
  `profiles`, `couples`, `couple_members`, `invitations`, `invitation_attempts`, índices,
  RLS en todas las tablas, triggers (`updated_at`, perfil automático al registrarse,
  máximo 2 miembros), RPC `create_couple`, `regenerate_invitation`, `redeem_invitation`,
  bucket privado `avatars` y publicación de Realtime.
- **Auth**: registro (con nombre), inicio de sesión, recuperación con código por correo,
  cambio de contraseña, cierre de sesión y sesión persistente (Preferences en Android,
  localStorage en web).
- **Vinculación**: crear espacio → código de 6 caracteres (sin I/O/0/1) que caduca en 24 h,
  copiar/compartir, regenerar, canjear. Mientras no hay pareja, solo se ve esta pantalla.
  Cuando la otra persona canjea el código, **la pantalla de quien lo creó cambia sola** a las
  pestañas (Realtime).
- **Perfil**: nombre, apodo cariñoso, foto (comprimida a 512 px WebP/JPEG antes de subirla,
  URL firmada), tema Sistema/Claro/Oscuro. Los cambios de perfil se ven al instante en el
  dispositivo de la pareja.
- **Inicio**: saludo, ambas fotos y días juntos en Aliapp. (Ánimo, cuenta regresiva y
  "Pienso en ti" llegan en las fases 3 y 4.)
- Pestañas activas en esta fase: **Inicio · Perfil** (Chat, Listas y Recuerdos se añaden en
  sus fases).

## Cómo probarla

### A. Pruebas automáticas (sin Supabase)

```powershell
npm run test:db
```

Aplica la migración en un Postgres en memoria y comprueba 18 casos: perfil automático,
códigos, caducidad, regeneración, canje, máximo 2 miembros, aislamiento RLS frente a un
tercero, columnas protegidas, límite de intentos y políticas de Storage.

```powershell
npm run lint
```

```powershell
npm run build
```

### B. Prueba manual con dos cuentas reales

Prepara el proyecto de Supabase según el README (pasos 2–7) y arranca `npm run dev`.
Usa **dos navegadores distintos** (p. ej. Chrome y Edge, o una ventana normal y otra de
incógnito) para tener dos sesiones a la vez. Desde un móvil usa la URL "Network" de Vite.

1. **Persona A** → _Regístrate_ con nombre, correo y contraseña.
   - Con _Confirm email_ activado: aparece "Revisa tu correo"; abre el enlace y luego inicia sesión.
2. A ve la pantalla **Vincúlate** (no hay pestañas). Pulsa **Crear espacio de pareja**.
   Aparece un código de 6 caracteres y "Caduca en 23 h 59 min".
3. Pulsa **Copiar** (aviso "Código copiado") y **Compartir**.
4. **Persona B** (otro navegador) se registra, entra y escribe el código en **Tengo un código**.
5. Al pulsar **Vincularnos**: B entra a las pestañas **y, sin recargar, A también** pasa a
   las pestañas en menos de 1 segundo.
6. En **Inicio** ambos ven las dos fotos (o iniciales) y la fecha de vinculación.
7. **Perfil** de A: cambia el apodo y guarda → en el Inicio de B el nombre cambia al instante.
   Sube una foto → B la ve al momento.
8. Cambia el tema a **Oscuro** y luego a **Sistema**.
9. **Cierra sesión** y vuelve a entrar: sigues vinculado. Cierra y reabre el navegador: la
   sesión sigue iniciada.
10. **Recuperar contraseña**: cierra sesión → _¿Olvidaste tu contraseña?_ → escribe el correo →
    copia el código del correo → nueva contraseña → entras directamente.

> **Nota sobre correos (plan gratuito)**: la confirmación de correo está desactivada, así que el
> registro entra directo. El correo de recuperación (paso 10) contiene un **enlace**: ábrelo en el
> mismo navegador y la app te pedirá la nueva contraseña. Hasta configurar un SMTP propio, ese
> correo solo llega a direcciones que sean miembros de tu organización de Supabase.

### Casos de error a comprobar

| Acción                                    | Resultado esperado                                   |
| ----------------------------------------- | ---------------------------------------------------- |
| Registro con campos vacíos                | Errores debajo de cada campo                         |
| Contraseña sin números o < 8              | "Incluye al menos un número" / "Mínimo 8 caracteres" |
| Login con contraseña errónea              | "Correo o contraseña incorrectos."                   |
| Canjear `ZZZZZZ`                          | "Ese código no existe o ya fue usado."               |
| Una tercera cuenta canjea el código usado | "Ese código no existe o ya fue usado."               |
| 10 códigos erróneos seguidos              | "Demasiados intentos fallidos…"                      |
| Pulsar **Generar un código nuevo**        | El código cambia y el anterior deja de funcionar     |
| Desconectar internet y pulsar un botón    | "No hay conexión…"                                   |
| Al reconectar                             | Los datos se refrescan solos (resincronización)      |

## Lista de verificación

- [ ] `npm run test:db` → "Todas las pruebas de base de datos pasaron"
- [ ] `npm run lint` sin errores y `npm run build` correcto
- [ ] Registro, confirmación de correo e inicio de sesión funcionan
- [ ] La sesión persiste tras cerrar y reabrir la app/navegador
- [ ] Recuperación de contraseña con código funciona
- [ ] Sin pareja solo se muestra la pantalla de vinculación
- [ ] El código tiene 6 caracteres, muestra la caducidad y se puede copiar/compartir/regenerar
- [ ] Al canjear, **ambos** dispositivos pasan a las pestañas sin recargar (< 1 s)
- [ ] Un tercero no puede unirse a una pareja completa
- [ ] Cambios de nombre/apodo/foto se ven al instante en el otro dispositivo
- [ ] Las fotos de perfil no son públicas (la URL firmada caduca en 1 h)
- [ ] Modo claro y oscuro se ven bien y legibles
- [ ] Cada pantalla muestra esqueletos al cargar y un estado de error con "Reintentar"
