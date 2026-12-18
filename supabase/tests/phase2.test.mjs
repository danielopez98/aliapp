/** Fase 2: mensajes, confirmaciones, imágenes y canales privados. */
import { randomUUID } from 'node:crypto';

const s = {};

async function setupCouple(db, as) {
  const mk = async (email) =>
    (await db.query(`insert into auth.users (email) values ($1) returning id`, [email])).rows[0].id;
  s.a = await mk('chat-a@test.dev');
  s.b = await mk('chat-b@test.dev');
  s.x = await mk('chat-x@test.dev');
  s.y = await mk('chat-y@test.dev');
  const res = (await as(s.a, `select public.create_couple() as r`)).rows[0].r;
  s.couple = res.couple_id;
  await as(s.b, `select public.redeem_invitation($1)`, [res.code]);
  // Otra pareja (x, y) para comprobar aislamiento.
  const res2 = (await as(s.x, `select public.create_couple() as r`)).rows[0].r;
  s.couple2 = res2.couple_id;
  await as(s.y, `select public.redeem_invitation($1)`, [res2.code]);
}

const insertMsg = (as, uid, couple, body, extra = {}) =>
  as(
    uid,
    `insert into messages (id, couple_id, created_by, body, image_path) values ($1, $2, $3, $4, $5) returning *`,
    [extra.id ?? randomUUID(), couple, extra.createdBy ?? uid, body, extra.image ?? null],
  );

export const tests = {
  'preparar dos parejas': async ({ db, as }) => {
    await setupCouple(db, as);
  },

  'enviar mensaje: autor y fechas los fija el servidor': async ({ as, assert }) => {
    const r = await insertMsg(as, s.a, s.couple, 'Hola amor', { createdBy: s.b });
    const m = r.rows[0];
    assert(m.created_by === s.a, 'created_by forzado a auth.uid()');
    assert(m.delivered_at === null && m.read_at === null, 'sin confirmaciones');
    s.m1 = m.id;
  },

  'reintento idempotente con el mismo id falla por duplicado (no duplica)': async ({
    as,
    expectError,
    assert,
  }) => {
    await expectError(insertMsg(as, s.a, s.couple, 'Hola amor', { id: s.m1 }), 'duplicate key');
    const r = await as(s.a, `select count(*)::int as n from messages`);
    assert(r.rows[0].n === 1, 'un solo mensaje');
  },

  'no se puede escribir en otra pareja ni mensajes vacíos': async ({ as, expectError }) => {
    await expectError(insertMsg(as, s.a, s.couple2, 'intruso'), 'row-level security');
    await expectError(insertMsg(as, s.a, s.couple, null), 'messages_has_content');
  },

  'la imagen debe estar en la carpeta de la pareja': async ({ as, expectError }) => {
    await expectError(
      insertMsg(as, s.a, s.couple, null, { image: `${s.couple2}/x.webp` }),
      'messages_image_in_couple_folder',
    );
  },

  'otra pareja no ve los mensajes': async ({ as, assert }) => {
    const r = await as(s.x, `select * from messages where couple_id = $1`, [s.couple]);
    assert(r.rows.length === 0, 'aislado');
  },

  'el cliente no puede marcar lectura a mano': async ({ as, assert, expectError }) => {
    await expectError(
      as(s.b, `update messages set read_at = now() where id = $1`, [s.m1]),
      'permission denied',
    );
    await expectError(as(s.a, `delete from messages where id = $1`, [s.m1]), 'permission denied');
    const r = await as(s.a, `select read_at from messages where id = $1`, [s.m1]);
    assert(r.rows[0].read_at === null, 'sigue sin leer');
  },

  'entregado: solo marca los mensajes de la pareja': async ({ as, assert }) => {
    const own = (await as(s.a, `select public.mark_messages_delivered() as n`)).rows[0].n;
    assert(own === 0, 'el autor no marca sus propios mensajes');
    const n = (await as(s.b, `select public.mark_messages_delivered() as n`)).rows[0].n;
    assert(n === 1, 'B marca 1 como entregado');
  },

  'leído: marca, registra historial y es idempotente': async ({ as, assert }) => {
    await insertMsg(as, s.a, s.couple, 'segundo');
    const n = (await as(s.b, `select public.mark_messages_read() as n`)).rows[0].n;
    assert(n === 2, `B lee 2 mensajes (fue ${n})`);
    const again = (await as(s.b, `select public.mark_messages_read() as n`)).rows[0].n;
    assert(again === 0, 'segunda llamada no hace nada');
    const reads = await as(s.a, `select * from message_reads`);
    assert(reads.rows.length === 2 && reads.rows.every((x) => x.created_by === s.b), 'historial');
    const m = await as(s.a, `select read_at, delivered_at from messages where id = $1`, [s.m1]);
    assert(m.rows[0].read_at && m.rows[0].delivered_at, 'A ve el doble check');
    const other = await as(s.x, `select * from message_reads`);
    assert(other.rows.length === 0, 'otra pareja no ve lecturas');
  },

  'storage chat-images: solo la carpeta de la propia pareja': async ({
    as,
    assert,
    expectError,
  }) => {
    await as(s.a, `insert into storage.objects (bucket_id, name) values ('chat-images', $1)`, [
      `${s.couple}/a.webp`,
    ]);
    await expectError(
      as(s.a, `insert into storage.objects (bucket_id, name) values ('chat-images', $1)`, [
        `${s.couple2}/a.webp`,
      ]),
      'row-level security',
    );
    const b = await as(s.b, `select name from storage.objects where bucket_id = 'chat-images'`);
    assert(b.rows.length === 1, 'la pareja ve la imagen');
    const x = await as(s.x, `select name from storage.objects where bucket_id = 'chat-images'`);
    assert(x.rows.length === 0, 'otra pareja no');
  },

  'canal privado: solo el topic de la propia pareja': async ({ db, assert }) => {
    const canJoin = async (uid, topic) =>
      db
        .transaction(async (tx) => {
          await tx.exec(`set local role authenticated`);
          await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
          await tx.query(`select set_config('realtime.topic', $1, true)`, [topic]);
          await tx.query(
            `insert into realtime.messages (topic, extension) values ($1, 'presence')`,
            [topic],
          );
          return true;
        })
        .catch(() => false);
    assert(await canJoin(s.a, `couple:${s.couple}`), 'A entra en su canal');
    assert(!(await canJoin(s.x, `couple:${s.couple}`)), 'X no entra en el canal ajeno');
  },

  'messages está en la publicación de Realtime': async ({ db, assert }) => {
    const r = await db.query(
      `select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'messages'`,
    );
    assert(r.rows.length === 1, 'publicada');
  },
};
