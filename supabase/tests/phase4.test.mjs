/** Fase 4: "Pienso en ti", recuerdos, tokens push y recordatorios programados. */
import { randomUUID } from 'node:crypto';

const s = {};

function ymd(d) {
  return d.toISOString().slice(0, 10);
}

export const tests = {
  'preparar pareja y tercero': async ({ db, as }) => {
    const mk = async (e) =>
      (await db.query(`insert into auth.users (email) values ($1) returning id`, [e])).rows[0].id;
    s.a = await mk('f4-a@test.dev');
    s.b = await mk('f4-b@test.dev');
    s.x = await mk('f4-x@test.dev');
    const r = (await as(s.a, `select public.create_couple() as r`)).rows[0].r;
    s.couple = r.couple_id;
    await as(s.b, `select public.redeem_invitation($1)`, [r.code]);
  },

  'pienso en ti: se envía y la pareja lo ve': async ({ as, assert }) => {
    const r = await as(
      s.a,
      `insert into thinking_of_you (couple_id) values ($1) returning created_by`,
      [s.couple],
    );
    assert(r.rows[0].created_by === s.a, 'autor = usuario actual');
    const v = await as(s.b, `select count(*)::int as n from thinking_of_you`);
    assert(v.rows[0].n === 1, 'B lo ve');
  },

  'pienso en ti: límite de ráfaga (TOO_FAST)': async ({ as, expectError }) => {
    await expectError(
      as(s.a, `insert into thinking_of_you (couple_id) values ($1)`, [s.couple]),
      'TOO_FAST',
    );
  },

  'pienso en ti: no se edita, no se borra, ni se suplanta': async ({ as, assert, expectError }) => {
    await expectError(
      as(s.b, `update thinking_of_you set created_at = now()`),
      'permission denied',
    );
    await expectError(as(s.b, `delete from thinking_of_you`), 'permission denied');
    const r = await as(
      s.b,
      `insert into thinking_of_you (couple_id, created_by) values ($1, $2) returning created_by`,
      [s.couple, s.a],
    );
    assert(r.rows[0].created_by === s.b, 'el autor lo fija el servidor');
  },

  'pienso en ti: ajenos no ven ni envían': async ({ as, assert, expectError }) => {
    const r = await as(s.x, `select count(*)::int as n from thinking_of_you`);
    assert(r.rows[0].n === 0, 'no ve');
    await expectError(
      as(s.x, `insert into thinking_of_you (couple_id) values ($1)`, [s.couple]),
      'row-level security',
    );
  },

  'recuerdos: crear en la carpeta de la pareja y editar por ambos': async ({ as, assert }) => {
    s.mem = randomUUID();
    await as(
      s.a,
      `insert into memories (id, couple_id, created_by, image_path, thumb_path, width, height, caption, taken_on)
       values ($1, $2, $3, $4, $5, 800, 600, 'Playa', '2026-08-01')`,
      [s.mem, s.couple, s.a, `${s.couple}/${s.mem}.webp`, `${s.couple}/${s.mem}_thumb.webp`],
    );
    await as(
      s.b,
      `update memories set caption = 'Playa al atardecer', updated_at = now() where id = $1`,
      [s.mem],
    );
    const r = await as(s.a, `select caption, created_by from memories where id = $1`, [s.mem]);
    assert(
      r.rows[0].caption === 'Playa al atardecer' && r.rows[0].created_by === s.a,
      'editado, autor intacto',
    );
  },

  'recuerdos: rutas fuera de la carpeta de la pareja se rechazan': async ({ as, expectError }) => {
    const id = randomUUID();
    await expectError(
      as(
        s.a,
        `insert into memories (id, couple_id, created_by, image_path, thumb_path, width, height, taken_on)
         values ($1, $2, $3, $4, $5, 10, 10, '2026-08-01')`,
        [id, s.couple, s.a, `otra/${id}.webp`, `${s.couple}/${id}_t.webp`],
      ),
      'memories_paths_in_couple_folder',
    );
  },

  'recuerdos: ajenos no ven, no editan, no borran': async ({ as, assert }) => {
    const r = await as(s.x, `select count(*)::int as n from memories`);
    assert(r.rows[0].n === 0, 'no ve');
    const u = await as(s.x, `update memories set caption = 'x' where id = $1 returning id`, [
      s.mem,
    ]);
    assert(u.rows.length === 0, 'no edita');
    const d = await as(s.x, `delete from memories where id = $1 returning id`, [s.mem]);
    assert(d.rows.length === 0, 'no borra');
  },

  'storage: bucket memories privado y por pareja': async ({ db, as, assert, expectError }) => {
    const b = (await db.query(`select public from storage.buckets where id = 'memories'`)).rows[0];
    assert(b && b.public === false, 'bucket privado');
    await as(s.a, `insert into storage.objects (bucket_id, name) values ('memories', $1)`, [
      `${s.couple}/foto.webp`,
    ]);
    const r = await as(
      s.b,
      `select count(*)::int as n from storage.objects where bucket_id = 'memories'`,
    );
    assert(r.rows[0].n === 1, 'la pareja ve el archivo');
    const x = await as(
      s.x,
      `select count(*)::int as n from storage.objects where bucket_id = 'memories'`,
    );
    assert(x.rows[0].n === 0, 'ajeno no lo ve');
    await expectError(
      as(s.x, `insert into storage.objects (bucket_id, name) values ('memories', $1)`, [
        `${s.couple}/intruso.webp`,
      ]),
      'row-level security',
    );
  },

  'push tokens: solo mediante RPC y cada uno ve los suyos': async ({ as, assert, expectError }) => {
    await expectError(
      as(s.a, `insert into push_tokens (created_by, token, platform) values ($1, $2, 'web')`, [
        s.a,
        'x'.repeat(40),
      ]),
      'permission denied',
    );
    s.token = `tok-${randomUUID()}`;
    await as(s.a, `select public.register_push_token($1, 'android')`, [s.token]);
    await as(s.a, `select public.register_push_token($1, 'android')`, [s.token]); // idempotente
    const mine = await as(s.a, `select count(*)::int as n from push_tokens`);
    assert(mine.rows[0].n === 1, 'A ve su token');
    const other = await as(s.b, `select count(*)::int as n from push_tokens`);
    assert(other.rows[0].n === 0, 'B no ve tokens de A');
  },

  'push tokens: el dispositivo pasa a la cuenta que inicia sesión; unregister': async ({
    db,
    as,
    assert,
  }) => {
    await as(s.b, `select public.register_push_token($1, 'android')`, [s.token]);
    const r = await db.query(`select created_by from push_tokens where token = $1`, [s.token]);
    assert(r.rows.length === 1 && r.rows[0].created_by === s.b, 'token reasignado a B');
    await as(s.a, `select public.unregister_push_token($1)`, [s.token]);
    const still = await db.query(`select count(*)::int as n from push_tokens where token = $1`, [
      s.token,
    ]);
    assert(still.rows[0].n === 1, 'A no puede borrar el token de B');
    await as(s.b, `select public.unregister_push_token($1)`, [s.token]);
    const gone = await db.query(`select count(*)::int as n from push_tokens where token = $1`, [
      s.token,
    ]);
    assert(gone.rows[0].n === 0, 'B lo borra');
  },

  'zona horaria: válida se guarda, inválida se rechaza': async ({ as, assert, expectError }) => {
    await as(s.b, `select public.set_couple_timezone('Europe/Madrid')`);
    const r = await as(s.a, `select timezone from couples where id = $1`, [s.couple]);
    assert(r.rows[0].timezone === 'Europe/Madrid', 'guardada');
    await expectError(
      as(s.a, `select public.set_couple_timezone('Marte/Olimpo')`),
      'INVALID_TIMEZONE',
    );
    await as(s.a, `select public.set_couple_timezone('America/Mexico_City')`);
  },

  'next_occurrence: anual, pasado, 29 de febrero': async ({ db, assert }) => {
    const q = async (d, y, t) =>
      ymd(
        (await db.query(`select public.next_occurrence($1::date, $2, $3::date) as o`, [d, y, t]))
          .rows[0].o,
      );
    assert((await q('2020-05-10', true, '2026-05-11')) === '2027-05-10', 'pasa al año siguiente');
    assert((await q('2020-05-10', true, '2026-05-10')) === '2026-05-10', 'hoy cuenta');
    assert(
      (await q('2028-02-29', true, '2027-01-01')) === '2027-02-28',
      '29-feb en año no bisiesto',
    );
    assert((await q('2026-12-24', false, '2027-01-01')) === '2026-12-24', 'no anual: fecha fija');
  },

  'recordatorios: se reservan a las 9:00 locales y una sola vez': async ({ db, as, assert }) => {
    // "Ahora" = 2026-06-09 15:30 UTC = 09:30 en Ciudad de México (UTC-6).
    const now = '2026-06-09T15:30:00Z';
    const ids = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    const ins = (id, title, date, sameDay, dayBefore, weekBefore) =>
      as(
        s.a,
        `insert into important_dates (id, couple_id, created_by, title, kind, event_date, yearly,
           remind_same_day, remind_day_before, remind_week_before)
         values ($1, $2, $3, $4, 'special', $5, false, $6, $7, $8)`,
        [id, s.couple, s.a, title, date, sameDay, dayBefore, weekBefore],
      );
    await ins(ids[0], 'Hoy', '2026-06-09', true, false, false);
    await ins(ids[1], 'Mañana', '2026-06-10', false, true, false);
    await ins(ids[2], 'Semana', '2026-06-16', false, false, true);
    await ins(ids[3], 'Mañana sin aviso', '2026-06-10', false, false, false);

    const early = await db.query(
      `select * from public.claim_due_reminders('2026-06-09T13:00:00Z') where couple_id = $1`,
      [s.couple],
    );
    assert(early.rows.length === 0, 'antes de las 9:00 locales no se envía nada');

    const first = await db.query(
      `select title, days_before from public.claim_due_reminders($1) where couple_id = $2 order by days_before`,
      [now, s.couple],
    );
    const got = first.rows.map((r) => `${r.title}:${r.days_before}`).join(',');
    assert(got === 'Hoy:0,Mañana:1,Semana:7', `reservados: ${got}`);

    const again = await db.query(
      `select * from public.claim_due_reminders($1) where couple_id = $2`,
      [now, s.couple],
    );
    assert(again.rows.length === 0, 'no se repiten');
  },

  'recordatorios: los usuarios no pueden invocarlos': async ({ as, expectError }) => {
    await expectError(as(s.a, `select * from public.claim_due_reminders()`), 'permission denied');
    await expectError(as(s.a, `select public.call_date_reminders()`), 'permission denied');
  },
};
