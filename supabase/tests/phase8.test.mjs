/** Videollamadas: estados, permisos y aislamiento entre parejas. */
const s = {};

const callStatus = async (db, id) =>
  (await db.query(`select status from public.calls where id = $1`, [id])).rows[0]?.status;

export const tests = {
  'llamadas: preparar dos parejas y una persona sola': async ({ db, as }) => {
    const mk = async (e) =>
      (await db.query(`insert into auth.users (email) values ($1) returning id`, [e])).rows[0].id;
    s.a = await mk('f8-a@test.dev');
    s.b = await mk('f8-b@test.dev');
    s.x = await mk('f8-x@test.dev');
    s.y = await mk('f8-y@test.dev');
    s.solo = await mk('f8-solo@test.dev');
    const r1 = (await as(s.a, `select public.create_couple() as r`)).rows[0].r;
    s.couple = r1.couple_id;
    await as(s.b, `select public.redeem_invitation($1)`, [r1.code]);
    const r2 = (await as(s.x, `select public.create_couple() as r`)).rows[0].r;
    await as(s.y, `select public.redeem_invitation($1)`, [r2.code]);
    await as(s.solo, `select public.create_couple()`);
  },

  'llamadas: A llama, B contesta y cuelgan': async ({ db, as, assert }) => {
    const c = (await as(s.a, `select * from public.start_call('video')`)).rows[0];
    assert(c.status === 'ringing' && c.created_by === s.a, 'sonando');
    s.call = c.id;
    const seen = await as(s.b, `select count(*)::int as n from calls where id = $1`, [c.id]);
    assert(seen.rows[0].n === 1, 'B la ve');
    const other = await as(s.x, `select count(*)::int as n from calls`);
    assert(other.rows[0].n === 0, 'otra pareja no');
    await as(s.b, `select public.answer_call($1, true)`, [c.id]);
    assert((await callStatus(db, c.id)) === 'accepted', 'aceptada');
    await as(s.a, `select public.end_call($1)`, [c.id]);
    assert((await callStatus(db, c.id)) === 'ended', 'terminada');
    // Colgar otra vez no falla.
    await as(s.b, `select public.end_call($1)`, [c.id]);
  },

  'llamadas: quien llama no puede contestarse; ocupado si ya hay una': async ({
    db,
    as,
    assert,
    expectError,
  }) => {
    const c = (await as(s.a, `select * from public.start_call('video')`)).rows[0];
    await expectError(as(s.a, `select public.answer_call($1, true)`, [c.id]), 'PERMISSION');
    await expectError(as(s.b, `select public.start_call('video')`), 'CALL_BUSY');
    await as(s.b, `select public.answer_call($1, false)`, [c.id]);
    assert((await callStatus(db, c.id)) === 'declined', 'rechazada');
    await expectError(as(s.b, `select public.answer_call($1, true)`, [c.id]), 'CALL_ENDED');
  },

  'llamadas: cancelar, perdida y caducidad a los 60 s': async ({ db, as, assert }) => {
    let c = (await as(s.a, `select * from public.start_call('video')`)).rows[0];
    await as(s.a, `select public.end_call($1)`, [c.id]);
    assert((await callStatus(db, c.id)) === 'cancelled', 'cancelada');
    c = (await as(s.a, `select * from public.start_call('video')`)).rows[0];
    await as(s.a, `select public.end_call($1, true)`, [c.id]);
    assert((await callStatus(db, c.id)) === 'missed', 'perdida');
    c = (await as(s.a, `select * from public.start_call('video')`)).rows[0];
    await db.query(
      `update public.calls set created_at = now() - interval '2 minutes' where id = $1`,
      [c.id],
    );
    const n = (await as(s.b, `select * from public.start_call('video')`)).rows[0];
    assert((await callStatus(db, c.id)) === 'missed', 'la vieja caduca');
    await as(s.b, `select public.end_call($1)`, [n.id]);
  },

  'llamadas: sin pareja, extraños y escritura directa': async ({ as, expectError }) => {
    await expectError(as(s.solo, `select public.start_call('video')`), 'NOT_IN_COUPLE');
    await expectError(as(s.x, `select public.end_call($1)`, [s.call]), 'CALL_NOT_FOUND');
    await expectError(
      as(s.a, `update calls set status = 'accepted' where id = $1`, [s.call]),
      'permission denied',
    );
  },

  'llamadas: canal de señalización solo de la propia pareja': async ({ db, assert }) => {
    const r = await db.query(
      `select count(*)::int as n from pg_policies where tablename = 'messages' and schemaname = 'realtime' and policyname like 'call_channel_%'`,
    );
    assert(r.rows[0].n === 2, 'políticas creadas');
  },
};
