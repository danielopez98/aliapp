import { IonButton, IonIcon, IonSpinner, IonText } from '@ionic/react';
import { useMutation } from '@tanstack/react-query';
import { mailUnreadOutline } from 'ionicons/icons';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FormInput } from '@/components/FormInput';
import { useZodForm } from '@/hooks/useZodForm';
import { errorMessage } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { notify } from '@/stores/uiStore';
import { resendConfirmation, signUp } from '../api';
import { AuthLayout } from '../components/AuthLayout';
import { registerSchema, type RegisterInput } from '../schemas';

export function RegisterPage() {
  const form = useZodForm(registerSchema, {
    displayName: '',
    email: '',
    password: '',
    confirm: '',
  });
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);

  const register = useMutation({
    mutationFn: (input: RegisterInput) => signUp(input),
    meta: { silent: true },
    onSuccess: (result, input) => {
      haptics.success();
      // Si la confirmación de correo está activa, no hay sesión todavía.
      if (result.needsConfirmation) setPendingEmail(input.email);
    },
    onError: () => {
      haptics.error();
    },
  });
  const resend = useMutation({
    mutationFn: resendConfirmation,
    onSuccess: () => {
      notify('Correo reenviado', 'success');
    },
  });

  if (pendingEmail) {
    return (
      <AuthLayout title="Revisa tu correo">
        <div className="state-view" role="status">
          <IonIcon icon={mailUnreadOutline} className="state-view__icon" aria-hidden="true" />
          <p className="state-view__text">
            Enviamos un enlace de confirmación a <strong>{pendingEmail}</strong>. Ábrelo y después
            inicia sesión.
          </p>
          <IonButton
            fill="outline"
            disabled={resend.isPending}
            onClick={() => {
              resend.mutate(pendingEmail);
            }}
          >
            Reenviar correo
          </IonButton>
          <Link to="/login" className="auth-links">
            Ir a iniciar sesión
          </Link>
        </div>
      </AuthLayout>
    );
  }

  const submit = (): void => {
    const data = form.validate();
    if (data) register.mutate(data);
  };

  return (
    <AuthLayout title="Crea tu cuenta" subtitle="Cada uno de ustedes necesita su propia cuenta.">
      <form
        className="form-stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <FormInput
          label="Tu nombre"
          autocomplete="name"
          maxlength={60}
          value={form.values.displayName}
          error={form.errors.displayName}
          onChange={(v) => {
            form.setField('displayName', v);
          }}
        />
        <FormInput
          label="Correo"
          type="email"
          autocomplete="email"
          inputmode="email"
          value={form.values.email}
          error={form.errors.email}
          onChange={(v) => {
            form.setField('email', v);
          }}
        />
        <FormInput
          label="Contraseña"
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

        {register.error && (
          <IonText color="danger" role="alert">
            <p className="field-error">{errorMessage(register.error)}</p>
          </IonText>
        )}

        <IonButton type="submit" expand="block" disabled={register.isPending}>
          {register.isPending ? <IonSpinner name="dots" /> : 'Crear cuenta'}
        </IonButton>
      </form>

      <nav className="auth-links" aria-label="Otras opciones">
        <span>
          ¿Ya tienes cuenta? <Link to="/login">Inicia sesión</Link>
        </span>
      </nav>
    </AuthLayout>
  );
}
