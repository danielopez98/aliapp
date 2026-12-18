/** Fase 1: perfiles, creación de pareja, invitaciones y RLS. */
async function newUser(db, email, name) {
  const r = await db.query(
    `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
    [email, JSON.stringify(name ? { display_name: name } : {})],
  );
  return r.rows[0].id;
}

const state = {};

/** Canje que devuelve {error} en vez de lanzar: lo convierte en excepción. */
async function redeem(as, uid, code) {
  const r = await as(uid, `select public.redeem_invitation($1) as res`, [code]);
  const res = r.rows[0].res;
  if (res.error) throw new Error(res.error);
  return res;
}

export const tests = {
  'el registro crea el perfil automáticamente': async ({ db, as, assert }) => {
    state.a = await newUser(db, 'ana@test.dev', 'Ana');
    state.b = await newUser(db, 'beto@test.dev', 'Beto');
    state.c = await newUser(db, 'carla@test.dev', null);
    const r = await as(state.a, `select display_name from profiles where id = $1`, [state.a]);
    assert(r.rows[0]?.display_name === 'Ana', 'perfil de Ana');
    const c = await db.query(`select display_name from profiles where id = $1`, [state.c]);
    assert(c.rows[0].display_name === 'carla', 'nombre por defecto desde el correo');
  },

  'sin pareja, nadie ve el perfil ajeno': async ({ as, assert }) => {
    const r = await as(state.a, `select id from profiles`);
    assert(r.rows.length === 1 && r.rows[0].id === state.a, 'solo ve su perfil');
  },

  'create_couple devuelve un código válido de 24 h': async ({ as, assert }) => {
    const r = await as(state.a, `select public.create_couple() as res`);
    const res = r.rows[0].res;
    assert(/^[A-HJ-NP-Z2-9]{6}$/.test(res.code), `código con formato válido: ${res.code}`);
    const hours = (new Date(res.expires_at) - Date.now()) / 3.6e6;
    assert(hours > 23.9 && hours <= 24, 'caduca en 24 h');
    state.couple = res.couple_id;
    state.code = res.code;
  },

  'no se puede crear un segundo espacio': async ({ as, expectError }) => {
    await expectError(as(state.a, `select public.create_couple()`), 'ALREADY_IN_COUPLE');
  },

  'no se puede canjear el propio código': async ({ as, expectError }) => {
    await expectError(
      as(state.a, `select public.redeem_invitation($1)`, [state.code]),
      'INVITE_OWN',
    );
  },

  'código inexistente → INVITE_INVALID': async ({ as, expectError }) => {
    await expectError(redeem(as, state.b, 'ZZZZZZ'), 'INVITE_INVALID');
  },

  'regenerar invalida el código anterior': async ({ as, assert, expectError }) => {
    const r = await as(state.a, `select public.regenerate_invitation() as res`);
    const old = state.code;
    state.code = r.rows[0].res.code;
    assert(old !== state.code, 'código distinto');
    await expectError(redeem(as, state.b, old), 'INVITE_INVALID');
  },

  'código caducado → INVITE_EXPIRED': async ({ db, as, expectError }) => {
    await db.query(
      `update invitations set expires_at = now() - interval '1 minute' where code = $1`,
      [state.code],
    );
    await expectError(redeem(as, state.b, state.code), 'INVITE_EXPIRED');
    const r = await as(state.a, `select public.regenerate_invitation() as res`);
    state.code = r.rows[0].res.code;
  },

  'canje correcto (insensible a mayúsculas) vincula a la pareja': async ({ as, assert }) => {
    const r = await as(state.b, `select public.redeem_invitation($1) as res`, [
      state.code.toLowerCase(),
    ]);
    assert(r.rows[0].res.couple_id === state.couple, 'misma pareja');
    const members = await as(state.a, `select user_id from couple_members`);
    assert(members.rows.length === 2, 'dos miembros visibles');
    const linked = await as(state.a, `select linked_at from couples`);
    assert(linked.rows[0].linked_at !== null, 'linked_at registrado');
  },

  'ya vinculados ven el perfil del otro': async ({ as, assert }) => {
    const r = await as(state.b, `select id from profiles order by display_name`);
    assert(r.rows.length === 2, 'Beto ve 2 perfiles');
  },

  'un tercero no puede unirse ni regenerar': async ({ as, expectError }) => {
    await expectError(as(state.a, `select public.regenerate_invitation()`), 'COUPLE_FULL');
    await expectError(redeem(as, state.c, state.code), 'INVITE_INVALID');
  },

  'capacidad máxima reforzada por trigger': async ({ db, expectError }) => {
    await expectError(
      db.query(`insert into couple_members (couple_id, user_id) values ($1, $2)`, [
        state.couple,
        state.c,
      ]),
      'COUPLE_FULL',
    );
  },

  'un tercero no ve nada de la pareja': async ({ as, assert }) => {
    const p = await as(state.c, `select id from profiles`);
    assert(p.rows.length === 1, 'Carla solo ve su perfil');
    const c = await as(state.c, `select id from couples`);
    assert(c.rows.length === 0, 'no ve la pareja');
    const m = await as(state.c, `select * from couple_members`);
    assert(m.rows.length === 0, 'no ve miembros');
    const i = await as(state.c, `select * from invitations`);
    assert(i.rows.length === 0, 'no ve invitaciones');
  },

  'solo se edita el propio perfil y no columnas protegidas': async ({
    as,
    assert,
    expectError,
  }) => {
    const r = await as(state.b, `update profiles set nickname = 'x' where id = $1 returning id`, [
      state.a,
    ]);
    assert(r.rows.length === 0, 'no edita a su pareja');
    const ok = await as(
      state.b,
      `update profiles set nickname = 'Osito' where id = $1 returning nickname`,
      [state.b],
    );
    assert(ok.rows[0].nickname === 'Osito', 'edita su apodo');
    await expectError(
      as(state.b, `update profiles set created_at = now() where id = $1`, [state.b]),
      'permission denied',
    );
  },

  'el cliente no puede insertar en tablas de pareja directamente': async ({ as, expectError }) => {
    await expectError(
      as(state.c, `insert into couples (created_by) values ($1)`, [state.c]),
      'row-level security',
    );
  },

  'límite de intentos fallidos de canje': async ({ as, expectError }) => {
    for (let i = 0; i < 10; i++) {
      await redeem(as, state.c, 'AAAAAA').catch(() => undefined);
    }
    await expectError(redeem(as, state.c, 'AAAAAA'), 'TOO_MANY_ATTEMPTS');
  },

  'storage de avatares: solo la propia carpeta para escribir, pareja para leer': async ({
    db,
    as,
    assert,
    expectError,
  }) => {
    await as(state.a, `insert into storage.objects (bucket_id, name) values ('avatars', $1)`, [
      `${state.a}/foto.webp`,
    ]);
    await expectError(
      as(state.a, `insert into storage.objects (bucket_id, name) values ('avatars', $1)`, [
        `${state.b}/x.webp`,
      ]),
      'row-level security',
    );
    const seenByB = await as(
      state.b,
      `select name from storage.objects where bucket_id = 'avatars'`,
    );
    assert(seenByB.rows.length === 1, 'la pareja ve el avatar');
    const seenByC = await as(
      state.c,
      `select name from storage.objects where bucket_id = 'avatars'`,
    );
    assert(seenByC.rows.length === 0, 'un tercero no lo ve');
    const bucket = await db.query(`select public from storage.buckets where id = 'avatars'`);
    assert(bucket.rows[0].public === false, 'bucket privado');
  },

  'publicación de Realtime incluye las tablas': async ({ db, assert }) => {
    const r = await db.query(
      `select tablename from pg_publication_tables where pubname = 'supabase_realtime'`,
    );
    const names = r.rows.map((x) => x.tablename);
    for (const t of ['profiles', 'couples', 'couple_members', 'invitations'])
      assert(names.includes(t), t);
  },
};
