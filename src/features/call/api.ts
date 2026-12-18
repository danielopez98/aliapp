import { z } from 'zod';
import { toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

export const callSchema = z.object({
  id: z.uuid(),
  couple_id: z.uuid(),
  created_by: z.uuid(),
  kind: z.enum(['video', 'audio']),
  status: z.enum(['ringing', 'accepted', 'declined', 'missed', 'cancelled', 'ended']),
  created_at: z.string(),
  answered_at: z.string().nullable(),
  ended_at: z.string().nullable(),
  ended_by: z.uuid().nullable(),
});
export type CallRow = z.infer<typeof callSchema>;

const COLUMNS =
  'id, couple_id, created_by, kind, status, created_at, answered_at, ended_at, ended_by';

/** Una llamada suena como máximo 45 s antes de darse por perdida. */
export const RING_TIMEOUT_MS = 45_000;

export async function startCall(): Promise<CallRow> {
  const res = await supabase.rpc('start_call', { p_kind: 'video' });
  if (res.error) throw toAppError(res.error);
  return callSchema.parse(res.data as unknown);
}

export async function answerCall(callId: string, accept: boolean): Promise<CallRow> {
  const res = await supabase.rpc('answer_call', {
    p_call_id: callId,
    p_accept: accept,
  });
  if (res.error) throw toAppError(res.error);
  return callSchema.parse(res.data as unknown);
}

export async function endCall(callId: string, missed = false): Promise<void> {
  const { error } = await supabase.rpc('end_call', { p_call_id: callId, p_missed: missed });
  if (error) throw toAppError(error);
}

/** Llamada de la pareja que está sonando ahora (al abrir la app desde el aviso). */
export async function fetchRingingCall(coupleId: string, userId: string): Promise<CallRow | null> {
  const since = new Date(Date.now() - RING_TIMEOUT_MS).toISOString();
  const { data, error } = await supabase
    .from('calls')
    .select(COLUMNS)
    .eq('couple_id', coupleId)
    .eq('status', 'ringing')
    .neq('created_by', userId)
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw toAppError(error);
  return data ? callSchema.parse(data) : null;
}

const FALLBACK_ICE: RTCIceServer[] = [
  { urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] },
];

/** Servidores para atravesar routers (STUN siempre; TURN si está configurado). */
export async function fetchIceServers(): Promise<RTCIceServer[]> {
  try {
    const res = await supabase.functions.invoke<{ iceServers?: RTCIceServer[] }>('call-ice', {
      method: 'POST',
      body: {},
    });
    const servers = res.error ? undefined : res.data?.iceServers;
    return servers?.length ? servers : FALLBACK_ICE;
  } catch {
    return FALLBACK_ICE;
  }
}
