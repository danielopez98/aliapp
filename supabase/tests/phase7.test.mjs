/** Mensajes de voz: columnas, restricciones y almacenamiento privado. */
import { randomUUID } from 'node:crypto';

const s = {};

const insertAudio = (as, uid, couple, path, duration) =>
  as(
    uid,
    `insert into messages (id, couple_id, created_by, audio_path, audio_duration_ms) values ($1, $2, $3, $4, $5) returning *`,
    [randomUUID(), couple, uid, path, duration],
  );

export const tests = {
  'voz: preparar dos parejas': async ({ db, as }) => {
    const mk = async (e) =>
      (await db.query(`insert into auth.users (email) values ($1) returning id`, [e])).rows[0].id;
    s.a = await mk('f7-a@test.dev');
    s.b = await mk('f7-b@test.dev');
    s.x = await mk('f7-x@test.dev');
    s.y = await mk('f7-y@test.dev');
    const r1 = (await as(s.a, `select public.create_couple() as r`)).rows[0].r;
    s.couple = r1.couple_id;
    await as(s.b, `select public.redeem_invitation($1)`, [r1.code]);
    const r2 = (await as(s.x, `select public.create_couple() as r`)).rows[0].r;
    s.couple2 = r2.couple_id;
    await as(s.y, `select public.redeem_invitation($1)`, [r2.code]);
  },

  'voz: un mensaje solo con audio se guarda y la pareja lo ve': async ({ as, assert }) => {
    const r = await insertAudio(as, s.a, s.couple, `${s.couple}/m1.webm`, 4200);
    assert(r.rows[0].audio_duration_ms === 4200 && r.rows[0].body === null, 'guardado');
    const b = await as(s.b, `select audio_path from messages where audio_path is not null`);
    assert(b.rows.length === 1, 'B lo ve');
    const x = await as(s.x, `select count(*)::int as n from messages where audio_path is not null`);
    assert(x.rows[0].n === 0, 'otra pareja no');
  },

  'voz: audio sin duración, o en la carpeta de otra pareja, se rechaza': async ({
    as,
    expectError,
  }) => {
    await expectError(
      insertAudio(as, s.a, s.couple, `${s.couple}/m2.webm`, null),
      'messages_audio_has_duration',
    );
    await expectError(
      insertAudio(as, s.a, s.couple, `${s.couple2}/m3.webm`, 1000),
      'messages_audio_in_couple_folder',
    );
  },

  'voz: un mensaje vacío sigue sin estar permitido': async ({ as, expectError }) => {
    await expectError(
      as(s.a, `insert into messages (id, couple_id, created_by) values ($1, $2, $3)`, [
        randomUUID(),
        s.couple,
        s.a,
      ]),
      'messages_has_content',
    );
  },

  'storage chat-audio: solo la carpeta de la propia pareja': async ({
    as,
    assert,
    expectError,
  }) => {
    await as(s.a, `insert into storage.objects (bucket_id, name) values ('chat-audio', $1)`, [
      `${s.couple}/m1.webm`,
    ]);
    await expectError(
      as(s.a, `insert into storage.objects (bucket_id, name) values ('chat-audio', $1)`, [
        `${s.couple2}/m1.webm`,
      ]),
      'row-level security',
    );
    const b = await as(s.b, `select name from storage.objects where bucket_id = 'chat-audio'`);
    assert(b.rows.length === 1, 'la pareja lo ve');
    const x = await as(s.x, `select name from storage.objects where bucket_id = 'chat-audio'`);
    assert(x.rows.length === 0, 'otra pareja no');
  },

  'storage chat-audio: bucket privado solo de audio': async ({ db, assert }) => {
    const r = await db.query(
      `select public, allowed_mime_types from storage.buckets where id = 'chat-audio'`,
    );
    assert(r.rows[0] && r.rows[0].public === false, 'privado');
    assert(r.rows[0].allowed_mime_types.includes('audio/webm'), 'acepta webm');
  },
};
