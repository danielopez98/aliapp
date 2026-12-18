import { z } from 'zod';

const email = z.email('Escribe un correo válido').trim().toLowerCase();
const password = z
  .string()
  .min(8, 'Mínimo 8 caracteres')
  .max(72, 'Máximo 72 caracteres')
  .regex(/[A-Za-z]/, 'Incluye al menos una letra')
  .regex(/\d/, 'Incluye al menos un número');

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Escribe tu contraseña'),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const registerSchema = z
  .object({
    displayName: z.string().trim().min(1, 'Escribe tu nombre').max(60, 'Máximo 60 caracteres'),
    email,
    password,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    path: ['confirm'],
    error: 'Las contraseñas no coinciden',
  });
export type RegisterInput = z.infer<typeof registerSchema>;

export const forgotSchema = z.object({ email });
export type ForgotInput = z.infer<typeof forgotSchema>;

export const resetSchema = z
  .object({
    code: z
      .string()
      .trim()
      .regex(/^\d{6,10}$/, 'Escribe el código que llegó a tu correo'),
    password,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    path: ['confirm'],
    error: 'Las contraseñas no coinciden',
  });
export type ResetInput = z.infer<typeof resetSchema>;

export const changePasswordSchema = z
  .object({ password, confirm: z.string() })
  .refine((v) => v.password === v.confirm, {
    path: ['confirm'],
    error: 'Las contraseñas no coinciden',
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
