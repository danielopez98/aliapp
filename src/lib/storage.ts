import { useQuery } from '@tanstack/react-query';
import { AppError, toAppError } from './errors';
import { supabase } from './supabase';

export type BucketName = 'avatars' | 'chat-images' | 'chat-audio' | 'memories';

const SIGNED_URL_TTL_SECONDS = 60 * 60; // 1 h

interface PendingSign {
  path: string;
  resolve: (url: string) => void;
  reject: (e: unknown) => void;
}
const signQueues = new Map<BucketName, PendingSign[]>();

/** Firma en una sola petición todas las rutas pedidas en el mismo instante. */
async function flushSignQueue(bucket: BucketName): Promise<void> {
  const batch = signQueues.get(bucket) ?? [];
  signQueues.delete(bucket);
  if (batch.length === 0) return;
  const paths = [...new Set(batch.map((b) => b.path))];
  try {
    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);
    if (error) throw toAppError(error);
    const byPath = new Map(data.map((d) => [d.path, d.signedUrl]));
    for (const item of batch) {
      const url = byPath.get(item.path);
      if (url) item.resolve(url);
      else item.reject(new AppError('UNKNOWN'));
    }
  } catch (e) {
    for (const item of batch) item.reject(toAppError(e));
  }
}

/**
 * URL firmada (1 h). Las peticiones simultáneas (p. ej. una galería) se
 * agrupan en una sola llamada a Storage.
 */
export function createSignedUrl(bucket: BucketName, path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const queue = signQueues.get(bucket);
    if (queue) {
      queue.push({ path, resolve, reject });
      return;
    }
    signQueues.set(bucket, [{ path, resolve, reject }]);
    setTimeout(() => {
      void flushSignQueue(bucket);
    }, 15);
  });
}

export async function uploadToBucket(
  bucket: BucketName,
  path: string,
  blob: Blob,
  contentType: string,
  options: { upsert?: boolean } = {},
): Promise<void> {
  const { error } = await supabase.storage.from(bucket).upload(path, blob, {
    contentType,
    cacheControl: '31536000',
    upsert: options.upsert ?? false,
  });
  if (error) throw toAppError(error);
}

export async function removeFromBucket(bucket: BucketName, paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { error } = await supabase.storage.from(bucket).remove(paths);
  if (error) throw toAppError(error);
}

/**
 * URL firmada cacheada (se renueva antes de caducar). Los archivos son
 * inmutables (cada subida usa una ruta nueva), así que la caché es segura.
 */
export function useSignedUrl(bucket: BucketName, path: string | null | undefined) {
  return useQuery({
    queryKey: ['signed-url', bucket, path],
    queryFn: () => createSignedUrl(bucket, path ?? ''),
    enabled: Boolean(path),
    staleTime: (SIGNED_URL_TTL_SECONDS - 5 * 60) * 1000,
    gcTime: SIGNED_URL_TTL_SECONDS * 1000,
    refetchOnWindowFocus: false,
  });
}
