import { IonInput, IonInputPasswordToggle } from '@ionic/react';
import type { ComponentProps } from 'react';

type IonInputProps = ComponentProps<typeof IonInput>;

interface FormInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
  type?: 'text' | 'email' | 'password' | 'number';
  autocomplete?: IonInputProps['autocomplete'];
  inputmode?: IonInputProps['inputmode'];
  maxlength?: number;
  helperText?: string;
  disabled?: boolean;
  counter?: boolean;
  onEnter?: () => void;
}

/** Campo de texto accesible con etiqueta flotante y mensaje de error. */
export function FormInput({
  label,
  value,
  onChange,
  error,
  type = 'text',
  autocomplete,
  inputmode,
  maxlength,
  helperText,
  disabled,
  counter,
  onEnter,
}: FormInputProps) {
  return (
    <IonInput
      className={`form-input ${error ? 'ion-invalid ion-touched' : ''}`}
      fill="outline"
      labelPlacement="floating"
      label={label}
      type={type}
      value={value}
      autocomplete={autocomplete}
      inputmode={inputmode}
      maxlength={maxlength}
      counter={counter}
      helperText={helperText}
      errorText={error}
      disabled={disabled}
      aria-invalid={error ? true : undefined}
      onIonInput={(e) => {
        onChange(e.detail.value ?? '');
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && onEnter) onEnter();
      }}
    >
      {type === 'password' && <IonInputPasswordToggle slot="end" />}
    </IonInput>
  );
}
