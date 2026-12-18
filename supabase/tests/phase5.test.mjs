/** Vinculación cruzada: los dos crearon espacio y uno canjea el código del otro. */
const s = {};

export const tests = {
  'vinculación cruzada: preparar dos espacios sin vincular': async ({ db, as }) => {
    const mk = async (e) =>
      (await db.query(`insert into auth.users (email) values ($1) returning id`, [e])).rows[0].id;
    s.a = await mk('f5-a@test.dev');
    s.b = await mk('f5-b@test.dev');
    s.c = await mk('f5-c@test.dev');
    s.ra = (await as(s.a, `select public.create_couple() as r`)).rows[0].r;
    s.rb = (await as(s.b, `select public.create_couple() as r`)).rows[0].r;
  },

  'vinculación cruzada: B canjea el código de A y su espacio vacío desaparece': async ({
    db,
    as,
    assert,
  }) => {
    const r = (await as(s.b, `select public.redeem_invitation($1) as r`, [s.ra.code])).rows[0].r;
    assert(r.couple_id === s.ra.couple_id, 'B se une al espacio de A');
    const gone = await db.query(`select count(*)::int as n from public.couples where id = $1`, [
      s.rb.couple_id,
    ]);
    assert(gone.rows[0].n === 0, 'el espacio vacío de B se borró');
    const members = await db.query(
      `select count(*)::int as n from public.couple_members where couple_id = $1`,
      [s.ra.couple_id],
    );
    assert(members.rows[0].n === 2, 'la pareja tiene 2 miembros');
  },

  'vinculación cruzada: el código del espacio borrado ya no sirve': async ({ as, assert }) => {
    const r = (await as(s.c, `select public.redeem_invitation($1) as r`, [s.rb.code])).rows[0].r;
    assert(r.error === 'INVITE_INVALID', 'código de B inválido');
  },

  'vinculación cruzada: un espacio ya vinculado no se abandona': async ({ as, expectError }) => {
    const rc = (await as(s.c, `select public.create_couple() as r`)).rows[0].r;
    await expectError(
      as(s.a, `select public.redeem_invitation($1)`, [rc.code]),
      'ALREADY_IN_COUPLE',
    );
  },
};
