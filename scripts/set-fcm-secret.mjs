// Guarda la cuenta de servicio de Firebase como secreto de Supabase (FCM_SERVICE_ACCOUNT)
// sin mostrarla en pantalla. Uso:
//   node scripts/set-fcm-secret.mjs                → busca el archivo más reciente en Descargas
//   node scripts/set-fcm-secret.mjs ruta\al\archivo.json
// Al terminar borra el archivo descargado (la llave queda solo en Supabase).
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

const PROJECT_REF = 'dwgptnojimgnnyodajuk';
const FIREBASE_PROJECT = 'aliapp-1ad8a';

function findDownloaded() {
  const dir = join(homedir(), 'Downloads');
  if (!existsSync(dir)) return null;
  const files = readdirSync(dir)
    .filter((f) => f.startsWith(FIREBASE_PROJECT) && f.endsWith('.json') && f.includes('adminsdk'))
    .map((f) => join(dir, f))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  return files[0] ?? null;
}

const file = process.argv[2] ?? findDownloaded();
if (!file || !existsSync(file)) {
  console.error(
    'No encontré el archivo de la llave. Descárgalo de Firebase (ver README) y vuelve a correr esto.',
  );
  process.exit(1);
}

let account;
try {
  account = JSON.parse(readFileSync(file, 'utf8'));
} catch {
  console.error('El archivo no es un JSON válido.');
  process.exit(1);
}
if (account.type !== 'service_account' || !account.private_key || !account.client_email) {
  console.error('Ese archivo no es una cuenta de servicio de Firebase.');
  process.exit(1);
}
if (account.project_id !== FIREBASE_PROJECT) {
  console.error(`La llave es del proyecto "${account.project_id}", no de ${FIREBASE_PROJECT}.`);
  process.exit(1);
}

// Archivo temporal .env: comillas simples = el valor se guarda tal cual.
const envFile = join(tmpdir(), `aliapp-fcm-${Date.now()}.env`);
writeFileSync(envFile, `FCM_SERVICE_ACCOUNT='${JSON.stringify(account)}'\n`, { mode: 0o600 });
try {
  const r = spawnSync(
    `npx --yes supabase@3.5.0 secrets set --env-file "${envFile}" --project-ref ${PROJECT_REF} --yes`,
    { stdio: ['ignore', 'ignore', 'pipe'], shell: true, encoding: 'utf8' },
  );
  if (r.status !== 0) {
    console.error('Supabase rechazó el secreto:', (r.stderr ?? '').split('\n').slice(-3).join(' '));
    process.exit(1);
  }
} finally {
  rmSync(envFile, { force: true });
}
rmSync(file, { force: true });
console.log(
  `Listo: llave de ${account.project_id} guardada en Supabase y archivo descargado borrado.`,
);
