import {
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonPage,
  IonSegment,
  IonSegmentButton,
  IonSpinner,
  IonTitle,
  IonToolbar,
  useIonAlert,
} from '@ionic/react';
import { useMutation } from '@tanstack/react-query';
import { cameraOutline, keyOutline, logOutOutline } from 'ionicons/icons';
import { useEffect, useRef, useState } from 'react';
import { Avatar } from '@/components/Avatar';
import { FormInput } from '@/components/FormInput';
import { ErrorState, SkeletonCard } from '@/components/StateViews';
import { changePassword, signOut } from '@/features/auth/api';
import { changePasswordSchema } from '@/features/auth/schemas';
import { useLinkedCouple } from '@/features/couple/CoupleContext';
import { NotificationsSection } from '@/features/push/NotificationsSection';
import { InstallCard } from '@/features/pwa/InstallCard';
import { useZodForm } from '@/hooks/useZodForm';
import { errorMessage } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { notify, useUiStore, type ThemePreference } from '@/stores/uiStore';
import { displayNameOf, useProfile, useUpdateProfile, useUploadAvatar } from '../hooks';
import { profileFormSchema, type Profile } from '../schemas';

export function ProfilePage() {
  const { userId, partnerId } = useLinkedCouple();
  const me = useProfile(userId);
  const partner = useProfile(partnerId);

  return (
    <IonPage>
      <IonHeader translucent>
        <IonToolbar>
          <IonTitle>Perfil</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent fullscreen className="ion-padding">
        <div className="narrow">
          {me.isError ? (
            <ErrorState error={me.error} onRetry={() => void me.refetch()} />
          ) : me.isPending ? (
            <>
              <SkeletonCard lines={1} avatar />
              <SkeletonCard lines={3} />
            </>
          ) : (
            <>
              <AvatarSection profile={me.data} />
              <ProfileForm profile={me.data} />
              {partner.data && (
                <section className="card partner-row" aria-label="Tu pareja">
                  <Avatar
                    path={partner.data.avatar_path}
                    name={partner.data.display_name}
                    size={44}
                  />
                  <div>
                    <p className="partner-row__label">Tu pareja</p>
                    <p className="partner-row__name">{displayNameOf(partner.data)}</p>
                  </div>
                </section>
              )}
              <InstallCard />
              <NotificationsSection />
              <ThemeSection />
              <SecuritySection />
            </>
          )}
        </div>
      </IonContent>
    </IonPage>
  );
}

function AvatarSection({ profile }: { profile: Profile }) {
  const upload = useUploadAvatar(profile.id);
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <section className="profile-avatar" aria-label="Foto de perfil">
      <Avatar path={profile.avatar_path} name={profile.display_name} size={112} />
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) upload.mutate({ file, previousPath: profile.avatar_path });
        }}
      />
      <IonButton
        fill="outline"
        size="small"
        disabled={upload.isPending}
        onClick={() => inputRef.current?.click()}
      >
        {upload.isPending ? (
          <IonSpinner name="dots" />
        ) : (
          <>
            <IonIcon slot="start" icon={cameraOutline} aria-hidden="true" />
            Cambiar foto
          </>
        )}
      </IonButton>
    </section>
  );
}

function ProfileForm({ profile }: { profile: Profile }) {
  const update = useUpdateProfile(profile.id);
  const form = useZodForm(profileFormSchema, {
    displayName: profile.display_name,
    nickname: profile.nickname ?? '',
  });
  const { reset } = form;

  // Si el perfil cambia en otro dispositivo, refleja los nuevos valores.
  useEffect(() => {
    reset({ displayName: profile.display_name, nickname: profile.nickname ?? '' });
  }, [profile.display_name, profile.nickname, reset]);

  const dirty =
    form.values.displayName.trim() !== profile.display_name ||
    form.values.nickname.trim() !== (profile.nickname ?? '');

  const submit = (): void => {
    const data = form.validate();
    if (!data) return;
    update.mutate({ display_name: data.displayName, nickname: data.nickname || null });
  };

  return (
    <form
      className="card form-stack"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <FormInput
        label="Nombre"
        autocomplete="name"
        maxlength={60}
        value={form.values.displayName}
        error={form.errors.displayName}
        onChange={(v) => {
          form.setField('displayName', v);
        }}
      />
      <FormInput
        label="Apodo cariñoso"
        helperText="Así te verá tu pareja en la app"
        maxlength={40}
        counter
        value={form.values.nickname}
        error={form.errors.nickname}
        onChange={(v) => {
          form.setField('nickname', v);
        }}
      />
      <IonButton type="submit" expand="block" disabled={!dirty || update.isPending}>
        {update.isPending ? <IonSpinner name="dots" /> : 'Guardar cambios'}
      </IonButton>
    </form>
  );
}

function ThemeSection() {
  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);
  return (
    <section className="card" aria-labelledby="theme-title">
      <h2 id="theme-title" className="card__title">
        Apariencia
      </h2>
      <IonSegment
        value={theme}
        onIonChange={(e) => {
          const v = e.detail.value;
          if (v === 'system' || v === 'light' || v === 'dark') {
            haptics.tap();
            setTheme(v satisfies ThemePreference);
          }
        }}
      >
        <IonSegmentButton value="system">
          <IonLabel>Sistema</IonLabel>
        </IonSegmentButton>
        <IonSegmentButton value="light">
          <IonLabel>Claro</IonLabel>
        </IonSegmentButton>
        <IonSegmentButton value="dark">
          <IonLabel>Oscuro</IonLabel>
        </IonSegmentButton>
      </IonSegment>
    </section>
  );
}

function SecuritySection() {
  const [open, setOpen] = useState(false);
  const [presentAlert] = useIonAlert();
  const form = useZodForm(changePasswordSchema, { password: '', confirm: '' });
  const change = useMutation({
    mutationFn: changePassword,
    onSuccess: () => {
      haptics.success();
      notify('Contraseña actualizada', 'success');
      form.reset({ password: '', confirm: '' });
      setOpen(false);
    },
  });

  return (
    <IonList inset className="settings-list">
      <IonListHeader>
        <IonLabel>Cuenta</IonLabel>
      </IonListHeader>
      <IonItem
        button
        detail={false}
        onClick={() => {
          setOpen((o) => !o);
        }}
      >
        <IonIcon slot="start" icon={keyOutline} aria-hidden="true" />
        <IonLabel>Cambiar contraseña</IonLabel>
      </IonItem>
      {open && (
        <form
          className="form-stack ion-padding"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const data = form.validate();
            if (data) change.mutate(data.password);
          }}
        >
          <FormInput
            label="Nueva contraseña"
            type="password"
            autocomplete="new-password"
            value={form.values.password}
            error={form.errors.password}
            onChange={(v) => {
              form.setField('password', v);
            }}
          />
          <FormInput
            label="Repite la contraseña"
            type="password"
            autocomplete="new-password"
            value={form.values.confirm}
            error={form.errors.confirm}
            onChange={(v) => {
              form.setField('confirm', v);
            }}
          />
          <IonButton type="submit" expand="block" disabled={change.isPending}>
            {change.isPending ? <IonSpinner name="dots" /> : 'Guardar contraseña'}
          </IonButton>
        </form>
      )}
      <IonItem
        button
        detail={false}
        onClick={() => {
          void presentAlert({
            header: 'Cerrar sesión',
            message: '¿Seguro que quieres salir en este dispositivo?',
            buttons: [
              { text: 'Cancelar', role: 'cancel' },
              {
                text: 'Salir',
                role: 'destructive',
                handler: () => {
                  signOut().catch((e: unknown) => {
                    notify(errorMessage(e));
                  });
                },
              },
            ],
          });
        }}
      >
        <IonIcon slot="start" icon={logOutOutline} color="danger" aria-hidden="true" />
        <IonLabel color="danger">Cerrar sesión</IonLabel>
      </IonItem>
    </IonList>
  );
}
