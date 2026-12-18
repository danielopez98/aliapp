import { z } from 'zod';

export const coupleSchema = z.object({
  id: z.uuid(),
  created_by: z.uuid(),
  linked_at: z.string().nullable(),
  created_at: z.string(),
});
export type Couple = z.infer<typeof coupleSchema>;

export const memberSchema = z.object({
  user_id: z.uuid(),
  created_at: z.string(),
});
export type CoupleMember = z.infer<typeof memberSchema>;

export const membershipSchema = z.object({ couple_id: z.uuid() });

export const invitationSchema = z.object({
  code: z.string().length(6),
  expires_at: z.string(),
});
export type Invitation = z.infer<typeof invitationSchema>;

export const createCoupleResultSchema = z.object({
  couple_id: z.uuid(),
  code: z.string().length(6),
  expires_at: z.string(),
});

/** El RPC devuelve la pareja o un código de error controlado. */
export const redeemResultSchema = z.union([
  z.object({ couple_id: z.uuid() }),
  z.object({ error: z.enum(['INVITE_INVALID', 'INVITE_EXPIRED']) }),
]);

/** Alfabeto sin caracteres ambiguos (coincide con generate_invite_code en SQL). */
export const INVITE_CODE_REGEX = /^[A-HJ-NP-Z2-9]{6}$/;

export const redeemFormSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(INVITE_CODE_REGEX, 'El código tiene 6 caracteres (letras y números)'),
});

export type CoupleState =
  | { status: 'none' }
  | { status: 'waiting'; couple: Couple; invitation: Invitation | null }
  | { status: 'linked'; couple: Couple; partnerId: string; members: CoupleMember[] };
