import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { haptics } from '@/lib/haptics';
import { notify } from '@/stores/uiStore';
import { fetchProfile, updateProfile, uploadAvatar } from './api';
import type { Profile } from './schemas';

export const profileKeys = {
  all: ['profiles'] as const,
  one: (id: string) => ['profiles', id] as const,
};

export function useProfile(id: string | null | undefined) {
  return useQuery({
    queryKey: profileKeys.one(id ?? ''),
    queryFn: () => fetchProfile(id ?? ''),
    enabled: Boolean(id),
  });
}

/** Nombre a mostrar: apodo si existe, si no el nombre. */
export function displayNameOf(profile: Profile | undefined, fallback = 'Tu amor'): string {
  if (!profile) return fallback;
  return profile.nickname?.trim() || profile.display_name;
}

export function useUpdateProfile(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: { display_name: string; nickname: string | null }) =>
      updateProfile(userId, patch),
    onSuccess: (profile) => {
      qc.setQueryData(profileKeys.one(userId), profile);
      haptics.success();
      notify('Perfil actualizado', 'success');
    },
  });
}

export function useUploadAvatar(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ file, previousPath }: { file: File; previousPath: string | null }) =>
      uploadAvatar(userId, file, previousPath),
    onSuccess: (profile) => {
      qc.setQueryData(profileKeys.one(userId), profile);
      haptics.success();
    },
  });
}
