# Fase 3 — Listas, fechas importantes y ánimo

## Qué incluye

- **SQL** (`supabase/migrations/20261207000300_fase3_listas_fechas_animo.sql`, ya aplicada):
  - `lists` y `list_items`.
  - `important_dates`, con sus opciones de recordatorio.
  - `moods`: un ánimo por persona y día.
  - RLS por pareja. El ánimo solo puede editarlo su autor.
  - Un trigger impide que un elemento apunte a una lista de otra pareja.
  - Todo se publica en Realtime.
- **Motor de sincronización** (`src/lib/sync/`), común a listas, fechas, ánimo y recuerdos:
  - **Escritura optimista.** El cambio se ve al instante, se guarda en una cola ("outbox") y
    se envía en orden. Si no hay conexión, espera y se envía solo al volver.
  - **Conflictos: gana el cambio más reciente (`updated_at`).** Lo decide el servidor: un
    trigger descarta cualquier escritura más antigua que la guardada. Así, un cambio hecho sin
    conexión hace una hora no pisa lo que tu pareja cambió hace un minuto.
  - **Inmutables en el servidor:** el autor, la pareja y la fecha de creación. Una fecha futura
    enviada por un reloj adelantado se limita a "ahora".
  - **Realtime:** un único canal por pareja para las cuatro tablas. Al reconectar se envía la
    cola y se recarga todo.
- **Listas** (pestaña Listas):
  - Tipos: compras, pendientes, ideas de citas u otra.
  - Cada tarjeta muestra el progreso.
  - Dentro de una lista: añadir, marcar como hecho (registra quién y cuándo), editar (toque
    largo o menú), deslizar para borrar, reordenar arrastrando y "Borrar completados".
- **Fechas importantes** (Inicio → tarjeta de cuenta regresiva → Fechas):
  - Tipos: aniversario, cumpleaños o especial.
  - Pueden repetirse cada año; un 29 de febrero pasa al 28 en los años no bisiestos.
  - Recordatorios configurables: el mismo día, 1 día antes o 1 semana antes. Los envía la
    Fase 4.
  - Muestra cuántos años se cumplen.
  - En Inicio aparece la cuenta regresiva de la próxima fecha.
- **Ánimo diario** (Inicio):
  - Un emoji de 10 posibles y una nota opcional para tu pareja.
  - El de tu pareja aparece en tiempo real.
  - Tocando "Semana" se ve el historial de 7 días de los dos, con sus notas.

## Cómo probarla

### A. Automático

```powershell
npm run test:db
```

Incluye 13 casos de esta fase:

- Ids generados por el cliente.
- Autor inmutable.
- Un cambio antiguo se descarta y uno reciente gana.
- Fechas futuras limitadas.
- Un elemento no puede apuntar a una lista de otra pareja.
- Aislamiento entre parejas.
- Borrado en cascada.
- Un solo ánimo por día.
- Las tablas están en Realtime.

### B. Manual con dos cuentas

Sigue [PRUEBAS-DOS-DISPOSITIVOS.md](PRUEBAS-DOS-DISPOSITIVOS.md), secciones 3 a 5.

## Checklist

- [x] Crear, renombrar, reordenar, completar y borrar listas y elementos, sincronizado en < 1 s.
- [x] Fechas con cuenta regresiva en Inicio y opciones de recordatorio.
- [x] Ánimo del día visible para la pareja en tiempo real; historial semanal.
- [x] Cambios sin conexión que se envían solos al reconectar; conflictos por `updated_at`.
- [x] Estados vacío, de carga (skeleton) y de error en cada pantalla.
