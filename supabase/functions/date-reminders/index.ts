// Edge Function date-reminders: pg_cron la llama cada hora. Reserva en la base
// de datos los recordatorios que tocan (9:00 hora local de cada pareja; cada
// uno solo una vez) y los envía por FCM a los dos.
import { adminClient, authorized, coupleMembers, json } from '../_shared/admin.ts';
import { sendToUsers } from '../_shared/fcm.ts';

interface DueReminder {
  couple_id: string;
  date_id: string;
  title: string;
  kind: 'anniversary' | 'birthday' | 'special';
  occurrence: string;
  days_before: 0 | 1 | 7;
}

const EMOJI = { anniversary: '💞', birthday: '🎂', special: '✨' } as const;

function text(r: DueReminder): { title: string; body: string } {
  const emoji = EMOJI[r.kind] ?? '📅';
  if (r.days_before === 0) {
    return { title: `${emoji} ¡Hoy es ${r.title}!`, body: 'Que sea un día precioso para los dos.' };
  }
  if (r.days_before === 1) {
    return { title: `${emoji} Mañana: ${r.title}`, body: '¿Ya tienen algo preparado?' };
  }
  return {
    title: `${emoji} Falta una semana: ${r.title}`,
    body: 'Aún hay tiempo para planear algo especial.',
  };
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (!authorized(req)) return json({ error: 'unauthorized' }, 401);

  try {
    const admin = adminClient();
    const { data, error } = await admin.rpc('claim_due_reminders');
    if (error) throw error;
    const due = (data ?? []) as DueReminder[];
    let sent = 0;
    for (const r of due) {
      const members = await coupleMembers(admin, r.couple_id);
      const { title, body } = text(r);
      sent += await sendToUsers(admin, members, {
        title,
        body,
        url: '/dates',
        tag: `date-${r.date_id}-${r.days_before}`,
      });
    }
    return json({ reminders: due.length, sent });
  } catch (e) {
    console.error('date-reminders', e);
    return json({ error: 'internal' }, 500);
  }
});
