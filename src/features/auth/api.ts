import { usePendingStore } from '@/features/chat/pendingStore';
import { unregisterThisDevice } from '@/features/push/push';
import { clearOfflineData } from '@/lib/offline/persist';
import { resetOutbox } from '@/lib/sync/outbox';
import { toAppError } from '@/lib/errors';
import { queryClient } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from './authStore';
import type { LoginInput, RegisterInput } from './schemas';

/** Capa de acceso a Supabase Auth. Todas las funciones lanzan AppError. */

function webRedirect(path: string): string | undefined {
  return typeof window !== 'undefined' && window.location.protocol.startsWith('http')
    ? `${window.location.origin}${path}`
    : undefined;
}

export async function signIn({ email, password }: LoginInput): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw toAppError(error);
}

/** Devuelve true si la sesión quedó iniciada (confirmación de correo desactivada). */
export async function signUp(input: RegisterInput): Promise<{ needsConfirmation: boolean }> {
  const redirect = webRedirect('/login');
  const { data, error } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      data: { display_name: input.displayName },
      ...(redirect ? { emailRedirectTo: redirect } : {}),
    },
  });
  if (error) throw toAppError(error);
  // Con "Confirm email" activo y correo ya registrado, Supabase devuelve un
  // usuario sin identidades para no revelar la existencia de la cuenta.
  if (data.user && data.user.identities?.length === 0) {
    throw toAppError({ code: 'user_already_exists', message: 'already registered' });
  }
  return { needsConfirmation: data.session === null };
}

export async function resendConfirmation(email: string): Promise<void> {
  const { error } = await supabase.auth.resend({ type: 'signup', email });
  if (error) throw toAppError(error);
}

/** Envía el correo de recuperación (incluye un código de 6 dígitos). */
export async function requestPasswordReset(email: string): Promise<void> {
  // En web el enlace del correo vuelve a la app; también se acepta el código.
  const redirect = webRedirect('/login');
  const { error } = await supabase.auth.resetPasswordForEmail(
    email,
    redirect ? { redirectTo: redirect } : undefined,
  );
  if (error) throw toAppError(error);
}

/** Verifica el código de recuperación y establece la nueva contraseña. */
export async function resetPasswordWithCode(
  email: string,
  code: string,
  password: string,
): Promise<void> {
  const auth = useAuthStore.getState();
  auth.setResettingWithCode(true);
  try {
    const { error: otpError } = await supabase.auth.verifyOtp({
      email,
      token: code,
      type: 'recovery',
    });
    if (otpError) throw toAppError(otpError);
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      // El código ya se gastó: se cierra la sesión para pedir uno nuevo.
      await supabase.auth.signOut();
      throw toAppError(error);
    }
    auth.setRecovering(false);
  } finally {
    auth.setResettingWithCode(false);
  }
}

export async function changePassword(password: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw toAppError(error);
}

export async function signOut(): Promise<void> {
  // Antes de cerrar sesión: este dispositivo deja de recibir avisos de la cuenta.
  await unregisterThisDevice();
  const { error } = await supabase.auth.signOut();
  queryClient.clear();
  // Nada de la cuenta queda en el dispositivo.
  resetOutbox();
  usePendingStore.getState().clear();
  await clearOfflineData();
  if (error) throw toAppError(error);
}
