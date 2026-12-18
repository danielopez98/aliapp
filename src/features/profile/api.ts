import { AppError, toAppError } from '@/lib/errors';
import { newUuid } from '@/lib/ids';
import { compressImage } from '@/lib/image';
import { removeFromBucket, uploadToBucket } from '@/lib/storage';
import { supabase } from '@/lib/supabase';
import { PROFILE_COLUMNS, profileSchema, type Profile } from './schemas';

export async function fetchProfiles(ids: string[]): Promise<Profile[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase.from('profiles').select(PROFILE_COLUMNS).in('id', ids);
  if (error) throw toAppError(error);
  return profileSchema.array().parse(data);
}

export async function fetchProfile(id: string): Promise<Profile> {
  const { data, error } = await supabase
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('id', id)
    .single();
  if (error) throw toAppError(error);
  return profileSchema.parse(data);
}

export async function updateProfile(
  id: string,
  patch: {
    display_name?: string;
    nickname?: string | null;
    avatar_path?: string | null;
    last_seen_at?: string;
  },
): Promise<Profile> {
  const { data, error } = await supabase
    .from('profiles')
    .update(patch)
    .eq('id', id)
    .select(PROFILE_COLUMNS)
    .single();
  if (error) throw toAppError(error);
  return profileSchema.parse(data);
}

/**
 * Comprime la foto, la sube a avatars/<uid>/ con nombre único, actualiza el
 * perfil y elimina la foto anterior.
 */
export async function uploadAvatar(userId: string, file: File, previousPath: string | null) {
  if (!file.type.startsWith('image/')) throw new AppError('FILE_TYPE');
  const image = await compressImage(file, { maxSize: 512, quality: 0.82 });
  const path = `${userId}/${newUuid()}.${image.extension}`;
  await uploadToBucket('avatars', path, image.blob, image.mime);
  const profile = await updateProfile(userId, { avatar_path: path });
  if (previousPath && previousPath !== path) {
    await removeFromBucket('avatars', [previousPath]).catch(() => undefined);
  }
  return profile;
}
