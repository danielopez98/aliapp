import { ZodError } from 'zod';

/**
 * Manejo centralizado de errores: cualquier excepción (Supabase, red, Zod,
 * RPC propias) se normaliza a AppError con un mensaje legible en español.
 */
export type AppErrorCode =
  | 'NETWORK'
  | 'AUTH_INVALID_CREDENTIALS'
  | 'AUTH_EMAIL_NOT_CONFIRMED'
  | 'AUTH_USER_EXISTS'
  | 'AUTH_WEAK_PASSWORD'
  | 'AUTH_OTP_INVALID'
  | 'AUTH_RATE_LIMIT'
  | 'NOT_AUTHENTICATED'
  | 'ALREADY_IN_COUPLE'
  | 'NOT_IN_COUPLE'
  | 'COUPLE_FULL'
  | 'INVITE_INVALID'
  | 'INVITE_EXPIRED'
  | 'INVITE_OWN'
  | 'TOO_MANY_ATTEMPTS'
  | 'TOO_FAST'
  | 'INVALID_TIMEZONE'
  | 'INVALID_LOCATION'
  | 'PERMISSION'
  | 'VALIDATION'
  | 'FILE_TOO_LARGE'
  | 'FILE_TYPE'
  | 'CALL_BUSY'
  | 'CALL_ENDED'
  | 'CALL_NOT_FOUND'
  | 'UNKNOWN';

const MESSAGES: Record<AppErrorCode, string> = {
  NETWORK: 'No hay conexión. Revisa tu internet e inténtalo de nuevo.',
  AUTH_INVALID_CREDENTIALS: 'Correo o contraseña incorrectos.',
  AUTH_EMAIL_NOT_CONFIRMED: 'Confirma tu correo antes de iniciar sesión (revisa tu bandeja).',
  AUTH_USER_EXISTS: 'Ya existe una cuenta con ese correo.',
  AUTH_WEAK_PASSWORD: 'La contraseña es demasiado débil.',
  AUTH_OTP_INVALID: 'El código no es válido o ya caducó.',
  AUTH_RATE_LIMIT: 'Demasiados intentos. Espera un momento y vuelve a probar.',
  NOT_AUTHENTICATED: 'Tu sesión terminó. Inicia sesión de nuevo.',
  ALREADY_IN_COUPLE: 'Ya formas parte de un espacio de pareja.',
  NOT_IN_COUPLE: 'Aún no perteneces a un espacio de pareja.',
  COUPLE_FULL: 'Ese espacio de pareja ya está completo.',
  INVITE_INVALID: 'Ese código no existe o ya fue usado.',
  INVITE_EXPIRED: 'Ese código caducó. Pide uno nuevo a tu pareja.',
  INVITE_OWN: 'No puedes canjear tu propio código: compártelo con tu pareja.',
  TOO_MANY_ATTEMPTS: 'Demasiados intentos fallidos. Inténtalo dentro de una hora.',
  TOO_FAST: 'Más despacio 💕: espera unos segundos antes de volver a enviarlo.',
  INVALID_TIMEZONE: 'Zona horaria no válida.',
  INVALID_LOCATION: 'La ubicación recibida no es válida.',
  PERMISSION: 'No tienes permiso para hacer esto.',
  VALIDATION: 'Revisa los datos del formulario.',
  FILE_TOO_LARGE: 'La imagen es demasiado grande.',
  FILE_TYPE: 'Formato de imagen no compatible.',
  CALL_BUSY: 'Ya hay una llamada en curso.',
  CALL_ENDED: 'Esa llamada ya terminó.',
  CALL_NOT_FOUND: 'No se encontró la llamada.',
  UNKNOWN: 'Algo salió mal. Inténtalo de nuevo.',
};

export class AppError extends Error {
  readonly code: AppErrorCode;
  override readonly cause: unknown;

  constructor(code: AppErrorCode, cause?: unknown, message?: string) {
    super(message ?? MESSAGES[code]);
    this.name = 'AppError';
    this.code = code;
    this.cause = cause;
  }
}

const RPC_CODES = new Set<AppErrorCode>([
  'NOT_AUTHENTICATED',
  'ALREADY_IN_COUPLE',
  'NOT_IN_COUPLE',
  'COUPLE_FULL',
  'INVITE_INVALID',
  'INVITE_EXPIRED',
  'INVITE_OWN',
  'TOO_MANY_ATTEMPTS',
  'TOO_FAST',
  'INVALID_TIMEZONE',
  'INVALID_LOCATION',
  'CALL_BUSY',
  'CALL_ENDED',
  'CALL_NOT_FOUND',
]);

function readString(obj: unknown, key: string): string | undefined {
  if (typeof obj === 'object' && obj !== null && key in obj) {
    const v = (obj as Record<string, unknown>)[key];
    return typeof v === 'string' ? v : undefined;
  }
  return undefined;
}

function readNumber(obj: unknown, key: string): number | undefined {
  if (typeof obj === 'object' && obj !== null && key in obj) {
    const v = (obj as Record<string, unknown>)[key];
    return typeof v === 'number' ? v : undefined;
  }
  return undefined;
}

export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof ZodError) return new AppError('VALIDATION', error);

  const message = readString(error, 'message') ?? '';
  const code = readString(error, 'code') ?? '';
  const status = readNumber(error, 'status');

  if (typeof navigator !== 'undefined' && !navigator.onLine) return new AppError('NETWORK', error);
  if (/Failed to fetch|NetworkError|Load failed|fetch failed/i.test(message)) {
    return new AppError('NETWORK', error);
  }

  // Excepciones propias lanzadas desde las funciones RPC (raise exception 'X').
  if (RPC_CODES.has(message as AppErrorCode)) return new AppError(message as AppErrorCode, error);

  // Errores de Supabase Auth.
  if (code === 'invalid_credentials' || /Invalid login credentials/i.test(message)) {
    return new AppError('AUTH_INVALID_CREDENTIALS', error);
  }
  if (code === 'email_not_confirmed' || /Email not confirmed/i.test(message)) {
    return new AppError('AUTH_EMAIL_NOT_CONFIRMED', error);
  }
  if (code === 'user_already_exists' || /already registered/i.test(message)) {
    return new AppError('AUTH_USER_EXISTS', error);
  }
  if (code === 'weak_password') return new AppError('AUTH_WEAK_PASSWORD', error);
  if (code === 'otp_expired' || /token has expired or is invalid/i.test(message)) {
    return new AppError('AUTH_OTP_INVALID', error);
  }
  if (
    code === 'over_request_rate_limit' ||
    code === 'over_email_send_rate_limit' ||
    status === 429
  ) {
    return new AppError('AUTH_RATE_LIMIT', error);
  }

  // Errores de PostgREST / RLS.
  if (code === '42501' || status === 403) return new AppError('PERMISSION', error);
  if (status === 401) return new AppError('NOT_AUTHENTICATED', error);

  return new AppError('UNKNOWN', error);
}

export function errorMessage(error: unknown): string {
  return toAppError(error).message;
}

/** Registra el error en consola (en desarrollo) sin exponer detalles al usuario. */
export function reportError(error: unknown, context?: string): void {
  if (import.meta.env.DEV) {
    console.error(`[Aliapp]${context ? ` ${context}` : ''}`, error);
  }
}
