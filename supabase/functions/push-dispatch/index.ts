// Edge Function push-dispatch: la base de datos la llama (pg_net) en cada
// mensaje, "Pienso en ti" y recuerdo nuevo, y avisa a la pareja por FCM.
// Protegida con el secreto compartido PUSH_DISPATCH_SECRET (no usa JWT).
import { adminClient, authorized, coupleMembers, displayName, json } from '../_shared/admin.ts';
import { sendToUsersDetailed, type PushContent } from '../_shared/fcm.ts';

interface Payload {
  type: 'message' | 'thinking' | 'memory' | 'call';
  record: {
    id: string;
    couple_id: string;
    created_by: string;
    body?: string | null;
    image_path?: string | null;
    caption?: string | null;
    audio_path?: string | null;
    audio_duration_ms?: number | null;
    kind?: string | null;
  };
}

const THINKING_LINES = [
  'Te manda un abrazo enorme 🤗',
  'Te tiene en su mente ahora mismo 💭',
  'Solo quería que lo supieras 💌',
  'Un besito a distancia 😘',
];

function truncate(text: string, max = 140): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function clock(ms: number): string {
  const s = Math.max(1, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function messagePreview(r: Payload['record']): string {
  if (r.audio_path) {
    return r.audio_duration_ms
      ? `🎤 Mensaje de voz (${clock(r.audio_duration_ms)})`
      : '🎤 Mensaje de voz';
  }
  const text = r.body?.trim();
  if (r.image_path) return text ? `📷 ${truncate(text)}` : '📷 Foto';
  return text ? truncate(text) : 'Nuevo mensaje';
}

function contentFor(p: Payload, sender: string): PushContent {
  switch (p.type) {
    case 'message':
      return {
        title: sender,
        body: messagePreview(p.record),
        url: '/chat',
        // Una notificación por mensaje (se apilan como en WhatsApp).
        tag: `chat-${p.record.id}`,
      };
    case 'thinking':
      return {
        title: `💗 ${sender} está pensando en ti`,
        body: THINKING_LINES[Math.floor(Math.random() * THINKING_LINES.length)] ?? '',
        url: '/home',
        tag: 'thinking',
      };
    case 'call':
      return {
        title: `📹 ${sender} te está videollamando`,
        body: 'Toca para contestar',
        url: `/chat?call=${p.record.id}`,
        tag: `call-${p.record.id}`,
      };
    case 'memory':
      return {
        title: '📸 Nuevo recuerdo',
        body: p.record.caption?.trim()
          ? `${sender}: ${truncate(p.record.caption.trim(), 100)}`
          : `${sender} añadió una foto al álbum`,
        url: '/memories',
        tag: `memory-${p.record.id}`,
      };
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (!authorized(req)) return json({ error: 'unauthorized' }, 401);

  let payload: Payload;
  try {
    payload = (await req.json()) as Payload;
  } catch {
    return json({ error: 'bad json' }, 400);
  }
  const { type, record } = payload;
  if (
    !['message', 'thinking', 'memory', 'call'].includes(type) ||
    !record?.couple_id ||
    !record.created_by
  ) {
    return json({ error: 'bad payload' }, 400);
  }

  try {
    const admin = adminClient();
    const members = await coupleMembers(admin, record.couple_id);
    const recipients = members.filter((id) => id !== record.created_by);
    if (recipients.length === 0) return json({ sent: 0 });
    const sender = await displayName(admin, record.created_by);
    const result = await sendToUsersDetailed(admin, recipients, contentFor(payload, sender));
    if (result.sent === 0) console.error('push-dispatch sin envíos', JSON.stringify(result));
    return json(result);
  } catch (e) {
    console.error('push-dispatch', e);
    return json({ error: 'internal' }, 500);
  }
});
