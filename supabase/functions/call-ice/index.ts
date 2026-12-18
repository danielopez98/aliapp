// Edge Function call-ice: devuelve los servidores ICE para las videollamadas.
// - STUN públicos siempre (bastan en la mayoría de redes Wi-Fi).
// - TURN de Cloudflare si están los secretos CLOUDFLARE_TURN_KEY_ID y
//   CLOUDFLARE_TURN_API_TOKEN: credenciales temporales (24 h) que permiten
//   conectar aunque las redes móviles bloqueen la conexión directa.
// - O TURN de Metered (gratis, sin tarjeta) con METERED_TURN_DOMAIN y
//   METERED_TURN_API_KEY.
// Requiere sesión (verify_jwt activo): solo usuarios de la app.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface IceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

const STUN: IceServer[] = [
  { urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] },
];

/** Metered / Open Relay (plan gratis sin tarjeta): METERED_TURN_DOMAIN + METERED_TURN_API_KEY. */
async function meteredServers(): Promise<IceServer[]> {
  const domain = Deno.env.get('METERED_TURN_DOMAIN');
  const apiKey = Deno.env.get('METERED_TURN_API_KEY');
  if (!domain || !apiKey) return [];
  const url = `https://${domain}/api/v1/turn/credentials?apiKey=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url);
  if (!res.ok) {
    console.error(`TURN de Metered respondió ${res.status}`);
    return [];
  }
  const body = (await res.json()) as unknown;
  return Array.isArray(body) ? (body as IceServer[]).filter((s) => s.urls) : [];
}

/** Lista fija de servidores (credencial de Metered sin caducidad): TURN_ICE_SERVERS (JSON). */
function staticServers(name: string): IceServer[] {
  const raw = Deno.env.get(name);
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as unknown;
    return Array.isArray(list) ? (list as IceServer[]).filter((s) => s.urls) : [];
  } catch {
    console.error(`${name} no es JSON válido`);
    return [];
  }
}

async function turnServers(): Promise<IceServer[]> {
  // Orden = preferencia: primero ExpressTURN (1000 GB/mes gratis), luego
  // Metered como respaldo. El navegador prueba los dos y usa el que conecte.
  const fixed = [
    ...staticServers('TURN_ICE_EXPRESS').filter((s) => s.username),
    ...staticServers('TURN_ICE_SERVERS'),
  ];
  if (fixed.length) return fixed;
  const metered = await meteredServers().catch((e: unknown) => {
    console.error('metered', e);
    return [] as IceServer[];
  });
  if (metered.length) return metered;
  const keyId = Deno.env.get('CLOUDFLARE_TURN_KEY_ID');
  const token = Deno.env.get('CLOUDFLARE_TURN_API_TOKEN');
  if (!keyId || !token) return [];
  const res = await fetch(
    `https://rtc.live.cloudflare.com/v1/turn/keys/${keyId}/credentials/generate-ice-servers`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: 86400 }),
    },
  );
  if (!res.ok) {
    console.error(`TURN de Cloudflare respondió ${res.status}`);
    return [];
  }
  const body = (await res.json()) as { iceServers?: IceServer | IceServer[] };
  const list = body.iceServers;
  return list ? (Array.isArray(list) ? list : [list]) : [];
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  let turn: IceServer[] = [];
  try {
    turn = await turnServers();
  } catch (e) {
    console.error('call-ice', e);
  }
  return new Response(JSON.stringify({ iceServers: [...STUN, ...turn], relay: turn.length > 0 }), {
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
});
