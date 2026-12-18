import { IonAvatar, IonSkeletonText } from '@ionic/react';
import { useState } from 'react';
import { useSignedUrl } from '@/lib/storage';

interface AvatarProps {
  path: string | null | undefined;
  name: string;
  size?: number;
  className?: string;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const second = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + second).toUpperCase() || '♥';
}

/** Foto de perfil desde el bucket privado, con iniciales como alternativa. */
export function Avatar({ path, name, size = 48, className }: AvatarProps) {
  const { data: url, isLoading } = useSignedUrl('avatars', path);
  const [failed, setFailed] = useState(false);
  const style = { width: size, height: size, fontSize: size * 0.4 };

  return (
    <IonAvatar className={`avatar ${className ?? ''}`} style={style}>
      {isLoading ? (
        <IonSkeletonText animated style={{ width: '100%', height: '100%', margin: 0 }} />
      ) : url && !failed ? (
        <img
          src={url}
          alt={`Foto de ${name}`}
          loading="lazy"
          decoding="async"
          onError={() => {
            setFailed(true);
          }}
        />
      ) : (
        <span className="avatar__initials" role="img" aria-label={`Foto de ${name}`}>
          {initials(name)}
        </span>
      )}
    </IonAvatar>
  );
}
