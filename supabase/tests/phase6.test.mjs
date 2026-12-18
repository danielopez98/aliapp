/** Ubicación en tiempo real: visibilidad, escritura solo por RPC, pausa y orden. */
const s = {};

export const tests = {
  'ubicación: preparar dos parejas y una persona sola': async ({ db, as }) => {
    const mk = async (e) =>
      (await db.query(`insert into auth.users (email) values ($1) returning id`, [e])).rows[0].id;
    s.a = await mk('f6-a@test.dev');
    s.b = await mk('f6-b@test.dev');
    s.x = await mk('f6-x@test.dev');
    s.y = await mk('f6-y@test.dev');
    s.solo = await mk('f6-solo@test.dev');
    const r1 = (await as(s.a, `select public.create_couple() as r`)).rows[0].r;
    await as(s.b, `select public.redeem_invitation($1)`, [r1.code]);
    const r2 = (await as(s.x, `select public.create_couple() as r`)).rows[0].r;
    await as(s.y, `select public.redeem_invitation($1)`, [r2.code]);
    await as(s.solo, `select public.create_couple()`);
  },

  'ubicación: la pareja la ve y otra pareja no': async ({ as, assert }) => {
    await as(s.a, `select public.update_my_location(19.4326, -99.1332, 12)`);
    const b = await as(s.b, `select lat, lng, accuracy from locations where user_id = $1`, [s.a]);
    assert(b.rows.length === 1 && Math.abs(b.rows[0].lat - 19.4326) < 1e-9, 'B ve a A');
    const x = await as(s.x, `select count(*)::int as n from locations`);
    assert(x.rows[0].n === 0, 'X no ve nada de la otra pareja');
  },

  'ubicación: no se escribe directo en la tabla': async ({ as, expectError }) => {
    await expectError(
      as(s.b, `update locations set lat = 0, lng = 0 where user_id = $1`, [s.a]),
      'permission denied',
    );
    await expectError(
      as(
        s.b,
        `insert into locations (user_id, couple_id, lat, lng) select $1, couple_id, 0, 0 from locations limit 1`,
        [s.b],
      ),
      'permission denied',
    );
  },

  'ubicación: una posición más vieja no pisa la nueva': async ({ as, assert }) => {
    await as(
      s.a,
      `select public.update_my_location(1, 1, null, null, null, now() - interval '1 hour')`,
    );
    const r = await as(s.b, `select lat from locations where user_id = $1`, [s.a]);
    assert(Math.abs(r.rows[0].lat - 19.4326) < 1e-9, 'se conserva la más reciente');
  },

  'ubicación: una fecha futura se limita a ahora': async ({ as, assert }) => {
    await as(
      s.a,
      `select public.update_my_location(20, -100, null, null, null, now() + interval '1 day')`,
    );
    const r = await as(
      s.a,
      `select lat, recorded_at <= now() as ok from locations where user_id = auth.uid()`,
    );
    assert(r.rows[0].lat === 20 && r.rows[0].ok, 'guardada con hora de ahora');
  },

  'ubicación: pausar borra la posición y no acepta nuevas': async ({ as, assert }) => {
    await as(s.a, `select public.set_location_sharing(false)`);
    let r = await as(s.b, `select sharing, lat from locations where user_id = $1`, [s.a]);
    assert(r.rows[0].sharing === false && r.rows[0].lat === null, 'pausada y sin coordenadas');
    await as(s.a, `select public.update_my_location(21, -101)`);
    r = await as(s.b, `select lat from locations where user_id = $1`, [s.a]);
    assert(r.rows[0].lat === null, 'en pausa no se guarda');
    await as(s.a, `select public.set_location_sharing(true)`);
    await as(s.a, `select public.update_my_location(21, -101)`);
    r = await as(s.b, `select lat from locations where user_id = $1`, [s.a]);
    assert(r.rows[0].lat === 21, 'al reanudar vuelve a guardarse');
  },

  'ubicación: valores inválidos y sin pareja vinculada': async ({ as, expectError }) => {
    await expectError(as(s.a, `select public.update_my_location(95, 0)`), 'INVALID_LOCATION');
    await expectError(as(s.solo, `select public.update_my_location(1, 1)`), 'NOT_IN_COUPLE');
  },

  'ubicación: está en Realtime': async ({ db, assert }) => {
    const r = await db.query(
      `select count(*)::int as n from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'locations'`,
    );
    assert(r.rows[0].n === 1, 'publicada');
  },
};
