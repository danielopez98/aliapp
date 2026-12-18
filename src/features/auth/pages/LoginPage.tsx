import { IonButton, IonSpinner, IonText } from '@ionic/react';
import { useMutation } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useZodForm } from '@/hooks/useZodForm';
import { errorMessage, toAppError } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { notify } from '@/stores/uiStore';
import { resendConfirmation, signIn } from '../api';
import { AuthLayout } from '../components/AuthLayout';
import { loginSchema, type LoginInput } from '../schemas';
import { FormInput } from '@/components/FormInput';

export function LoginPage() {
  const form = useZodForm(loginSchema, { email: '', password: '' });
  const login = useMutation({
    mutationFn: (input: LoginInput) => signIn(input),
    meta: { silent: true },
    onSuccess: () => {
      haptics.success();
    },
    onError: () => {
      haptics.error();
    },
  });
  const resend = useMutation({
    mutationFn: resendConfirmation,
    onSuccess: () => {
      notify('Te reenviamos el correo de confirmación', 'success');
    },
  });

  const submit = (): void => {
    const data = form.validate();
    if (data) login.mutate(data);
  };

  const notConfirmed =
    login.error !== null && toAppError(login.error).code === 'AUTH_EMAIL_NOT_CONFIRMED';

  return (
    <AuthLayout title="Hola de nuevo" subtitle="Inicia sesión para entrar a su espacio.">
      <form
        className="form-stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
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
          autocomplete="current-password"
          value={form.values.password}
          error={form.errors.password}
          onChange={(v) => {
            form.setField('password', v);
          }}
          onEnter={submit}
        />

        {login.error && (
          <IonText color="danger" role="alert">
            <p className="field-error">{errorMessage(login.error)}</p>
          </IonText>
        )}
        {notConfirmed && (
          <IonButton
            fill="clear"
            size="small"
            disabled={resend.isPending}
            onClick={() => {
              resend.mutate(form.values.email.trim().toLowerCase());
            }}
          >
            Reenviar correo de confirmación
          </IonButton>
        )}

        <IonButton type="submit" expand="block" disabled={login.isPending}>
          {login.isPending ? <IonSpinner name="dots" /> : 'Entrar'}
        </IonButton>
      </form>

      <nav className="auth-links" aria-label="Otras opciones">
        <Link to="/forgot-password">¿Olvidaste tu contraseña?</Link>
        <span>
          ¿Aún no tienes cuenta? <Link to="/register">Regístrate</Link>
        </span>
      </nav>
    </AuthLayout>
  );
}
