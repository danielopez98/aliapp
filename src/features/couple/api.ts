import { AppError, toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import {
  coupleSchema,
  createCoupleResultSchema,
  invitationSchema,
  memberSchema,
  membershipSchema,
  redeemResultSchema,
  type CoupleState,
} from './schemas';

/** Lee el estado de vinculación del usuario actual. */
export async function fetchCoupleState(userId: string): Promise<CoupleState> {
  const { data: membership, error: mErr } = await supabase
    .from('couple_members')
    .select('couple_id')
    .eq('user_id', userId)
    .maybeSingle();
  if (mErr) throw toAppError(mErr);
  if (!membership) return { status: 'none' };

  const coupleId = membershipSchema.parse(membership).couple_id;

  const [coupleRes, membersRes, inviteRes] = await Promise.all([
    supabase
      .from('couples')
      .select('id, created_by, linked_at, created_at')
      .eq('id', coupleId)
      .single(),
    supabase.from('couple_members').select('user_id, created_at').eq('couple_id', coupleId),
    supabase
      .from('invitations')
      .select('code, expires_at')
      .eq('couple_id', coupleId)
      .is('redeemed_at', null)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  if (coupleRes.error) throw toAppError(coupleRes.error);
  if (membersRes.error) throw toAppError(membersRes.error);
  if (inviteRes.error) throw toAppError(inviteRes.error);

  const couple = coupleSchema.parse(coupleRes.data);
  const members = memberSchema.array().parse(membersRes.data);
  const partner = members.find((m) => m.user_id !== userId);

  if (partner && members.length === 2) {
    return { status: 'linked', couple, partnerId: partner.user_id, members };
  }
  return {
    status: 'waiting',
    couple,
    invitation: inviteRes.data ? invitationSchema.parse(inviteRes.data) : null,
  };
}

export async function createCouple() {
  const res = await supabase.rpc('create_couple');
  if (res.error) throw toAppError(res.error);
  return createCoupleResultSchema.parse(res.data as unknown);
}

export async function regenerateInvitation() {
  const res = await supabase.rpc('regenerate_invitation');
  if (res.error) throw toAppError(res.error);
  return createCoupleResultSchema.parse(res.data as unknown);
}

export async function redeemInvitation(code: string) {
  const res = await supabase.rpc('redeem_invitation', { p_code: code });
  if (res.error) throw toAppError(res.error);
  const result = redeemResultSchema.parse(res.data as unknown);
  if ('error' in result) throw new AppError(result.error);
  return result;
}
