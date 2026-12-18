import { IonButton, IonSpinner, IonText } from '@ionic/react';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FormInput } from '@/components/FormInput';
import { useZodForm } from '@/hooks/useZodForm';
import { errorMessage } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { notify } from '@/stores/uiStore';
import { requestPasswordReset, resetPasswordWithCode } from '../api';
import { AuthLayout } from '../components/AuthLayout';
import { forgotSchema, resetSchema, type ResetInput } from '../schemas';

/**
 * Recuperación en dos pasos con código por correo: funciona igual en web y
 * en Android sin depender de enlaces profundos.
 *
 * Una sola IonPage para los dos pasos: si cada paso montara su propia página,
 * Ionic dejaría la nueva marcada como invisible (pantalla en negro).
 */
export function ForgotPasswordPage() {
  const [email, setEmail] = useState<string | null>(null);
  return email ? (
    <AuthLayout
      title="Nueva contraseña"
      subtitle={`Te enviamos un código de 6 dígitos a ${email}. Escríbelo aquí (revisa también la carpeta de spam).`}
    >
      <ResetStep
        email={email}
        onBack={() => {
          setEmail(null);
        }}
      />
    </AuthLayout>
  ) : (
    <AuthLayout
      title="Recupera tu contraseña"
      subtitle="Te enviaremos un código a tu correo para crear una nueva."
    >
      <RequestStep onSent={setEmail} />
    </AuthLayout>
  );
}

function RequestStep({ onSent }: { onSent: (email: string) => void }) {
  const form = useZodForm(forgotSchema, { email: '' });
  const request = useMutation({
    mutationFn: requestPasswordReset,
    meta: { silent: true },
    onSuccess: (_d, email) => {
      haptics.success();
      onSent(email);
    },
  });

  const submit = (): void => {
    const data = form.validate();
    if (data) request.mutate(data.email);
  };

  return (
    <>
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
          onEnter={submit}
        />
        {request.error && (
          <IonText color="danger" role="alert">
            <p className="field-error">{errorMessage(request.error)}</p>
          </IonText>
        )}
        <IonButton type="submit" expand="block" disabled={request.isPending}>
          {request.isPending ? <IonSpinner name="dots" /> : 'Enviar código'}
        </IonButton>
      </form>
      <nav className="auth-links" aria-label="Otras opciones">
        <Link to="/login">Volver a iniciar sesión</Link>
      </nav>
    </>
  );
}

function ResetStep({ email, onBack }: { email: string; onBack: () => void }) {
  const form = useZodForm(resetSchema, { code: '', password: '', confirm: '' });
  const reset = useMutation({
    mutationFn: (input: ResetInput) => resetPasswordWithCode(email, input.code, input.password),
    meta: { silent: true },
    onSuccess: () => {
      haptics.success();
      notify('Contraseña actualizada. ¡Bienvenida/o de vuelta!', 'success');
    },
    onError: () => {
      haptics.error();
    },
  });
  const resend = useMutation({
    mutationFn: () => requestPasswordReset(email),
    onSuccess: () => {
      notify('Código reenviado', 'success');
    },
  });

  const submit = (): void => {
    const data = form.validate();
    if (data) reset.mutate(data);
  };

  return (
    <form
      className="form-stack"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <FormInput
        label="Código del correo"
        inputmode="numeric"
        autocomplete="one-time-code"
        maxlength={10}
        value={form.values.code}
        error={form.errors.code}
        onChange={(v) => {
          form.setField('code', v.replace(/\D/g, ''));
        }}
      />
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
      {reset.error && (
        <IonText color="danger" role="alert">
          <p className="field-error">{errorMessage(reset.error)}</p>
        </IonText>
      )}
      <IonButton type="submit" expand="block" disabled={reset.isPending}>
        {reset.isPending ? <IonSpinner name="dots" /> : 'Guardar contraseña'}
      </IonButton>
      <IonButton
        fill="clear"
        disabled={resend.isPending}
        onClick={() => {
          resend.mutate();
        }}
      >
        Reenviar código
      </IonButton>
      <IonButton fill="clear" color="medium" onClick={onBack}>
        Usar otro correo
      </IonButton>
    </form>
  );
}
