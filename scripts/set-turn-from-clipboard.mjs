// Guarda en Supabase (secreto TURN_ICE_SERVERS) la credencial TURN de Metered,
// sin mostrarla. Uso: node scripts/set-turn-from-clipboard.mjs
// 1) Si en el portapapeles está la configuración copiada con el botón
//    "Copy ICE servers configuration", la usa.
// 2) Si no, pide el usuario y la contraseña (la contraseña no se ve al pegarla).
import { execFileSync, spawnSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const PROJECT_REF = 'dwgptnojimgnnyodajuk';
const HOST = 'global.relay.metered.ca';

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

function fromClipboard() {
  let text = '';
  try {
    text = execFileSync('powershell', ['-NoProfile', '-Command', 'Get-Clipboard -Raw'], {
      encoding: 'utf8',
    });
  } catch {
    return null;
  }
  const start = text.indexOf('[');
  const end = text.lastIndexOf(']');
  if (start < 0 || end < start) return null;
  try {
    const list = Function(`"use strict"; return (${text.slice(start, end + 1)});`)();
    return Array.isArray(list) ? list : null;
  } catch {
    return null;
  }
}

const isTurn = (s) =>
  s &&
  [].concat(s.urls ?? []).some((u) => String(u).startsWith('turn')) &&
  s.username &&
  s.credential;

let servers = (fromClipboard() ?? []).filter((s) => s && s.urls);
if (!servers.some(isTurn)) {
  console.log('En Metered → Credentials → fila "aliapp": copia el Username y la Password.');
  const username = await ask('Pega el Username y presiona Enter: ');
  const credential = await ask('Pega la Password y presiona Enter: ', true);
  if (!/^[A-Za-z0-9]{8,}$/.test(username) || credential.length < 6) {
    console.error('Eso no parece un usuario y contraseña de Metered. Revisa los dos valores.');
    process.exit(1);
  }
  if (credential === username) {
    console.error(
      'Pegaste el Username también como Password. Copia la Password (botón de copiar junto a los puntitos ••••) y vuelve a correr esto.',
    );
    process.exit(1);
  }
  servers = [
    { urls: 'stun:stun.relay.metered.ca:80' },
    { urls: `turn:${HOST}:80`, username, credential },
    { urls: `turn:${HOST}:80?transport=tcp`, username, credential },
    { urls: `turn:${HOST}:443`, username, credential },
    { urls: `turns:${HOST}:443?transport=tcp`, username, credential },
  ];
}

const envFile = join(tmpdir(), `aliapp-ice-${Date.now()}.env`);
writeFileSync(envFile, `TURN_ICE_SERVERS='${JSON.stringify(servers)}'\n`, { mode: 0o600 });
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
console.log(`Listo: ${servers.filter(isTurn).length} servidores TURN guardados en Supabase.`);
