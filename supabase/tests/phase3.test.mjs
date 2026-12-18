/** Fase 3: listas, fechas, ánimo, RLS y resolución de conflictos por updated_at. */
import { randomUUID } from 'node:crypto';

const s = {};

export const tests = {
  'preparar pareja y tercero': async ({ db, as }) => {
    const mk = async (e) =>
      (await db.query(`insert into auth.users (email) values ($1) returning id`, [e])).rows[0].id;
    s.a = await mk('f3-a@test.dev');
    s.b = await mk('f3-b@test.dev');
    s.x = await mk('f3-x@test.dev');
    const r = (await as(s.a, `select public.create_couple() as r`)).rows[0].r;
    s.couple = r.couple_id;
    await as(s.b, `select public.redeem_invitation($1)`, [r.code]);
  },

  'crear lista e ítems (id del cliente)': async ({ as, assert }) => {
    s.list = randomUUID();
    await as(
      s.a,
      `insert into lists (id, couple_id, created_by, title, kind) values ($1, $2, $3, 'Súper', 'shopping')`,
      [s.list, s.couple, s.a],
    );
    s.item = randomUUID();
    await as(
      s.b,
      `insert into list_items (id, couple_id, list_id, created_by, text, position) values ($1, $2, $3, $4, 'Leche', 1)`,
      [s.item, s.couple, s.list, s.b],
    );
    const r = await as(s.a, `select text, created_by from list_items`);
    assert(r.rows.length === 1 && r.rows[0].created_by === s.b, 'A ve el ítem de B');
  },

  'ambos editan (upsert) y el autor no cambia': async ({ as, assert }) => {
    const t = new Date().toISOString();
    await as(
      s.a,
      `insert into list_items (id, couple_id, list_id, created_by, text, done, position, updated_at)
       values ($1, $2, $3, $4, 'Leche', true, 1, $5)
       on conflict (id) do update set text = excluded.text, done = excluded.done, updated_at = excluded.updated_at, created_by = excluded.created_by`,
      [s.item, s.couple, s.list, s.a, t],
    );
    const r = await as(s.b, `select done, created_by, updated_at from list_items where id = $1`, [
      s.item,
    ]);
    assert(r.rows[0].done === true, 'marcado');
    assert(r.rows[0].created_by === s.b, 'created_by inmutable');
    s.itemUpdated = r.rows[0].updated_at;
  },

  'conflicto: un cambio más antiguo (offline) se descarta': async ({ as, assert }) => {
    const old = new Date(Date.now() - 60_000).toISOString();
    await as(
      s.b,
      `update list_items set done = false, text = 'Leche vieja', updated_at = $2 where id = $1`,
      [s.item, old],
    );
    const r = await as(s.a, `select done, text from list_items where id = $1`, [s.item]);
    assert(r.rows[0].done === true && r.rows[0].text === 'Leche', 'gana la versión más reciente');
  },

  'conflicto: un cambio más reciente gana; fechas futuras se limitan a now()': async ({
    as,
    assert,
  }) => {
    const future = new Date(Date.now() + 3_600_000).toISOString();
    await as(s.b, `update list_items set text = 'Leche de avena', updated_at = $2 where id = $1`, [
      s.item,
      future,
    ]);
    const r = await as(s.a, `select text, updated_at from list_items where id = $1`, [s.item]);
    assert(r.rows[0].text === 'Leche de avena', 'aplicado');
    assert(
      new Date(r.rows[0].updated_at).getTime() <= Date.now() + 1000,
      'updated_at no queda en el futuro',
    );
  },

  'sin updated_at del cliente se usa now()': async ({ as, assert }) => {
    const before = (await as(s.a, `select updated_at from list_items where id = $1`, [s.item]))
      .rows[0].updated_at;
    await as(s.a, `update list_items set position = 2 where id = $1`, [s.item]);
    const after = (await as(s.a, `select updated_at from list_items where id = $1`, [s.item]))
      .rows[0].updated_at;
    assert(new Date(after) >= new Date(before), 'avanza');
  },

  'un ítem no puede apuntar a la lista de otra pareja': async ({ db, as, expectError }) => {
    const r2 = (await as(s.x, `select public.create_couple() as r`)).rows[0].r;
    const y = (
      await db.query(`insert into auth.users (email) values ('f3-y@test.dev') returning id`)
    ).rows[0].id;
    await as(y, `select public.redeem_invitation($1)`, [r2.code]);
    s.couple2 = r2.couple_id;
    await expectError(
      as(
        s.x,
        `insert into list_items (id, couple_id, list_id, created_by, text) values ($1, $2, $3, $4, 'x')`,
        [randomUUID(), s.couple2, s.list, s.x],
      ),
      'LIST_MISMATCH',
    );
  },

  'otra pareja no ve ni toca listas ajenas': async ({ as, assert }) => {
    const r = await as(s.x, `select * from lists where couple_id = $1`, [s.couple]);
    assert(r.rows.length === 0, 'no ve');
    const u = await as(s.x, `update list_items set text = 'hack' where id = $1 returning id`, [
      s.item,
    ]);
    assert(u.rows.length === 0, 'no edita');
    const d = await as(s.x, `delete from lists where id = $1 returning id`, [s.list]);
    assert(d.rows.length === 0, 'no borra');
  },

  'borrar lista borra sus ítems': async ({ as, assert }) => {
    await as(s.b, `delete from lists where id = $1`, [s.list]);
    const r = await as(s.a, `select count(*)::int n from list_items`);
    assert(r.rows[0].n === 0, 'cascada');
  },

  'fechas importantes: crear y validar': async ({ as, assert, expectError }) => {
    await as(
      s.a,
      `insert into important_dates (id, couple_id, created_by, title, kind, event_date, remind_week_before) values ($1, $2, $3, 'Aniversario', 'anniversary', '2024-02-14', true)`,
      [randomUUID(), s.couple, s.a],
    );
    const r = await as(
      s.b,
      `select title, remind_same_day, remind_week_before from important_dates`,
    );
    assert(r.rows[0].title === 'Aniversario' && r.rows[0].remind_week_before, 'visible para B');
    await expectError(
      as(
        s.a,
        `insert into important_dates (id, couple_id, created_by, title, event_date, kind) values ($1, $2, $3, 'x', '2024-01-01', 'otro')`,
        [randomUUID(), s.couple, s.a],
      ),
      'check constraint',
    );
  },

  'ánimo: uno por día, cada uno solo el suyo': async ({ as, assert, expectError }) => {
    s.moodA = randomUUID();
    await as(
      s.a,
      `insert into moods (id, couple_id, created_by, mood_date, emoji) values ($1, $2, $3, '2026-12-07', '😊')`,
      [s.moodA, s.couple, s.a],
    );
    await expectError(
      as(
        s.a,
        `insert into moods (id, couple_id, created_by, mood_date, emoji) values ($1, $2, $3, '2026-12-07', '😢')`,
        [randomUUID(), s.couple, s.a],
      ),
      'moods_one_per_day',
    );
    // Upsert por id (mismo día) actualiza.
    await as(
      s.a,
      `insert into moods (id, couple_id, created_by, mood_date, emoji, note) values ($1, $2, $3, '2026-12-07', '🥰', 'Feliz')
                   on conflict (id) do update set emoji = excluded.emoji, note = excluded.note, updated_at = excluded.updated_at`,
      [s.moodA, s.couple, s.a],
    );
    const r = await as(s.b, `select emoji, note from moods`);
    assert(r.rows[0].emoji === '🥰' && r.rows[0].note === 'Feliz', 'B ve el ánimo de A');
    const u = await as(s.b, `update moods set emoji = '😡' where id = $1 returning id`, [s.moodA]);
    assert(u.rows.length === 0, 'B no edita el ánimo de A');
  },

  'tablas de la fase en Realtime': async ({ db, assert }) => {
    const r = await db.query(
      `select tablename from pg_publication_tables where pubname = 'supabase_realtime'`,
    );
    const names = r.rows.map((x) => x.tablename);
    for (const t of ['lists', 'list_items', 'important_dates', 'moods'])
      assert(names.includes(t), t);
  },
};
