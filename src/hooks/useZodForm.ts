import { useCallback, useState } from 'react';
import type { z } from 'zod';

export type FieldErrors<T> = Partial<Record<keyof T, string>>;

/**
 * Formulario mínimo validado con Zod: valores, errores por campo y
 * validación al enviar. Los errores de un campo se limpian al editarlo.
 */
export function useZodForm<S extends z.ZodType<Record<string, unknown>, Record<string, unknown>>>(
  schema: S,
  initial: z.input<S>,
) {
  type Input = z.input<S>;
  const [values, setValues] = useState<Input>(initial);
  const [errors, setErrors] = useState<FieldErrors<Input>>({});

  const setField = useCallback(<K extends keyof Input>(key: K, value: Input[K]) => {
    setValues((v) => ({ ...(v as Record<string, unknown>), [key]: value }) as Input);
    setErrors((e) => {
      if (e[key] === undefined) return e;
      const next = { ...e };
      next[key] = undefined;
      return next;
    });
  }, []);

  /** Devuelve los datos validados o null (y rellena los errores). */
  const validate = useCallback((): z.output<S> | null => {
    const result = schema.safeParse(values);
    if (result.success) {
      setErrors({});
      return result.data;
    }
    const next: FieldErrors<Input> = {};
    for (const issue of result.error.issues) {
      const key = issue.path[0] as keyof Input | undefined;
      if (key !== undefined && next[key] === undefined) next[key] = issue.message;
    }
    setErrors(next);
    return null;
  }, [schema, values]);

  const reset = useCallback((next: Input) => {
    setValues(next);
    setErrors({});
  }, []);

  return { values, errors, setField, validate, reset };
}
