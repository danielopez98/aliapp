/**
 * Pruebas de las migraciones SQL con PGlite (Postgres en WASM), sin Docker.
 * Ejecuta: npm run test:db
 * Carga los stubs de Supabase, aplica todas las migraciones en orden y
 * ejecuta los casos de prueba de cada fase (archivos phase*.test.mjs).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(here, '..', 'migrations');

const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(readFileSync(join(here, 'supabase_stubs.sql'), 'utf8'));

for (const file of readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort()) {
  try {
    await db.exec(readFileSync(join(migrationsDir, file), 'utf8'));
    console.log(`✔ migración ${file}`);
  } catch (e) {
    console.error(`✘ migración ${file}: ${e.message}`);
    process.exit(1);
  }
}

/** Ejecuta SQL como un usuario autenticado concreto (o como servicio si uid es null). */
export async function as(uid, sql, params = []) {
  return db.transaction(async (tx) => {
    if (uid) {
      await tx.exec(`set local role authenticated`);
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
    }
    return tx.query(sql, params);
  });
}

export async function expectError(promise, code) {
  try {
    await promise;
  } catch (e) {
    if (!String(e.message).includes(code))
      throw new Error(`Se esperaba ${code}, llegó: ${e.message}`);
    return;
  }
  throw new Error(`Se esperaba el error ${code} pero no hubo error`);
}

export function assert(cond, msg) {
  if (!cond) throw new Error(`Falló: ${msg}`);
}

const ctx = { db, as, expectError, assert };
let failed = 0;
for (const file of readdirSync(here)
  .filter((f) => /^phase\d.*\.test\.mjs$/.test(f))
  .sort()) {
  const mod = await import(new URL(file, import.meta.url).href);
  for (const [name, fn] of Object.entries(mod.tests)) {
    try {
      await fn(ctx);
      console.log(`  ✔ ${file} › ${name}`);
    } catch (e) {
      failed += 1;
      console.error(`  ✘ ${file} › ${name}\n    ${e.message}`);
    }
  }
}
await db.close();
if (failed) {
  console.error(`\n${failed} prueba(s) fallaron`);
  process.exit(1);
}
console.log('\nTodas las pruebas de base de datos pasaron');
