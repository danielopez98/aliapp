import { IonButton, IonSpinner } from '@ionic/react';
import { useMutation } from '@tanstack/react-query';
import { FormInput } from '@/components/FormInput';
import { useZodForm } from '@/hooks/useZodForm';
import { haptics } from '@/lib/haptics';
import { notify } from '@/stores/uiStore';
import { changePassword, signOut } from '../api';
import { useAuthStore } from '../authStore';
import { AuthLayout } from '../components/AuthLayout';
import { changePasswordSchema } from '../schemas';

/** Se muestra tras abrir el enlace de recuperación del correo. */
export function SetNewPasswordPage() {
  const setRecovering = useAuthStore((s) => s.setRecovering);
  const form = useZodForm(changePasswordSchema, { password: '', confirm: '' });
  const save = useMutation({
    mutationFn: changePassword,
    onSuccess: () => {
      haptics.success();
      notify('Contraseña actualizada', 'success');
      setRecovering(false);
    },
  });

  const submit = (): void => {
    const data = form.validate();
    if (data) save.mutate(data.password);
  };

  return (
    <AuthLayout title="Crea tu nueva contraseña" subtitle="Elige una contraseña que recuerdes.">
      <form
        className="form-stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <FormInput
          label="Nueva contraseña"
          type="password"
          autocomplete="new-password"
          helperText="Mínimo 8 caracteres, con letras y números"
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
          onEnter={submit}
        />
        <IonButton type="submit" expand="block" disabled={save.isPending}>
          {save.isPending ? <IonSpinner name="dots" /> : 'Guardar contraseña'}
        </IonButton>
        <IonButton
          fill="clear"
          color="medium"
          onClick={() => {
            setRecovering(false);
            void signOut();
          }}
        >
          Cancelar
        </IonButton>
      </form>
    </AuthLayout>
  );
}
