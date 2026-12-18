// Guarda la credencial de ExpressTURN (plan gratis: 1000 GB/mes) como secreto
// TURN_ICE_EXPRESS en Supabase, sin mostrarla. Uso:
//   node scripts/set-expressturn.mjs
// Pide el servidor (p. ej. relay1.expressturn.com:3478), el usuario y la
// contraseña que muestra el panel de ExpressTURN. Metered queda de respaldo.
import { spawnSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const PROJECT_REF = 'dwgptnojimgnnyodajuk';

function ask(question, hidden = false) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      rl._writeToOutput = (s) => {
        if (s.startsWith(question)) rl.output.write(question);
        else if (s.includes('\n') || s.includes('\r')) rl.output.write('\n');
        else rl.output.write('*');
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

let host = await ask('Pega el servidor TURN (ej. relay1.expressturn.com:3478) y presiona Enter: ');
host = host
  .replace(/^(turns?|stun):/i, '')
  .replace(/^https?:\/\//i, '')
  .replace(/[/?].*$/, '');
if (host && !/:\d+$/.test(host)) host = `${host}:3478`;
const username = await ask('Pega el Username y presiona Enter: ');
const credential = await ask('Pega la Password y presiona Enter: ', true);

if (!/^[a-z0-9.-]+\.[a-z]{2,}:\d+$/i.test(host)) {
  console.error('Eso no parece un servidor TURN. Cópialo tal cual del panel de ExpressTURN.');
  process.exit(1);
}
if (username.length < 4 || credential.length < 4) {
  console.error('Falta el usuario o la contraseña.');
  process.exit(1);
}
if (credential === username) {
  console.error(
    'Pegaste el Username también como Password. Copia la Password y vuelve a correr esto.',
  );
  process.exit(1);
}

const servers = [
  { urls: `turn:${host}`, username, credential },
  { urls: `turn:${host}?transport=tcp`, username, credential },
];
const envFile = join(tmpdir(), `aliapp-express-${Date.now()}.env`);
writeFileSync(envFile, `TURN_ICE_EXPRESS='${JSON.stringify(servers)}'\n`, { mode: 0o600 });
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
console.log('Listo: ExpressTURN guardado como servidor principal (Metered queda de respaldo).');
