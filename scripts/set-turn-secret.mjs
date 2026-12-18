// Guarda la llave TURN de Metered (plan gratis, sin tarjeta) como secretos de
// Supabase para que las videollamadas conecten también con datos móviles. Uso:
//   node scripts/set-turn-secret.mjs
// Pide el dominio de tu app en Metered (p. ej. aliapp.metered.live) y la API Key
// (no se ve al pegarla), comprueba que funcionan y los guarda en Supabase.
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

let domain = await ask('Pega el dominio de Metered (ej. aliapp.metered.live) y presiona Enter: ');
domain = domain
  .replace(/^https?:\/\//, '')
  .replace(/\/.*$/, '')
  .toLowerCase();
if (domain && !domain.includes('.')) domain = `${domain}.metered.live`;
const apiKey = await ask('Pega la API Key y presiona Enter: ', true);
if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain) || apiKey.length < 10) {
  console.error('Eso no parece un dominio y una API Key de Metered. Revisa los dos valores.');
  process.exit(1);
}

console.log('Comprobando con Metered…');
const res = await fetch(
  `https://${domain}/api/v1/turn/credentials?apiKey=${encodeURIComponent(apiKey)}`,
);
const body = res.ok ? await res.json().catch(() => null) : null;
const hasTurn =
  Array.isArray(body) &&
  body.some((s) => [].concat(s.urls ?? []).some((u) => String(u).startsWith('turn')));
if (!hasTurn) {
  console.error(
    `Metered no aceptó esos datos (código ${res.status}). Revisa el dominio y la API Key.`,
  );
  process.exit(1);
}

const envFile = join(tmpdir(), `aliapp-turn-${Date.now()}.env`);
writeFileSync(envFile, `METERED_TURN_DOMAIN='${domain}'\nMETERED_TURN_API_KEY='${apiKey}'\n`, {
  mode: 0o600,
});
try {
  const r = spawnSync(
    `npx --yes supabase@3.5.0 secrets set --env-file "${envFile}" --project-ref ${PROJECT_REF} --yes`,
    { stdio: ['ignore', 'ignore', 'pipe'], shell: true, encoding: 'utf8' },
  );
  if (r.status !== 0) {
    console.error(
      'Supabase rechazó los secretos:',
      (r.stderr ?? '').split('\n').slice(-3).join(' '),
    );
    process.exit(1);
  }
} finally {
  rmSync(envFile, { force: true });
}
console.log('Listo: llave TURN válida y guardada en Supabase. Las videollamadas ya pueden usarla.');
