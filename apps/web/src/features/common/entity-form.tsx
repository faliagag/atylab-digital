'use client';
import { useForm, type DefaultValues, type FieldValues, type Path } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export interface FieldSpec<T> {
  name: Path<T> & string;
  label: string;
  type?: 'text' | 'email' | 'date' | 'number' | 'textarea' | 'select';
  options?: { value: string; label: string }[];
  placeholder?: string;
  hint?: string;
  /** Ocupa las dos columnas */
  full?: boolean;
}

/**
 * Formulario genérico (React Hook Form + Zod) para fichas maestras.
 * La validación del cliente es de conveniencia: el backend valida siempre.
 */
export function EntityForm<S extends z.ZodType<FieldValues, FieldValues>>({
  schema,
  fields,
  defaultValues,
  onSubmit,
  onCancel,
  submitLabel = 'Guardar',
}: {
  schema: S;
  fields: FieldSpec<z.input<S>>[];
  defaultValues: DefaultValues<z.input<S>>;
  onSubmit: (values: z.output<S>) => Promise<void>;
  onCancel: () => void;
  submitLabel?: string;
}) {
  const form = useForm<z.input<S>, unknown, z.output<S>>({
    resolver: zodResolver(schema as never) as never,
    defaultValues,
  });
  const { register, formState } = form;
  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map((f) => {
          const err = (formState.errors as Record<string, { message?: string }>)[f.name]?.message;
          const id = `f-${f.name}`;
          const common = { id, 'aria-invalid': !!err, ...register(f.name) };
          return (
            <div key={f.name} className={cn(f.full && 'sm:col-span-2')}>
              <Field label={f.label} htmlFor={id} error={err} hint={f.hint}>
                {f.type === 'textarea' ? (
                  <Textarea {...common} placeholder={f.placeholder} />
                ) : f.type === 'select' ? (
                  <NativeSelect {...common}>
                    {f.options?.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </NativeSelect>
                ) : (
                  <Input {...common} type={f.type ?? 'text'} placeholder={f.placeholder} />
                )}
              </Field>
            </div>
          );
        })}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" loading={formState.isSubmitting}>
          {submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Convierte cadenas vacías en null (campos opcionales en la API). */
export function emptyToNull<T extends Record<string, unknown>>(v: T): T {
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x === '' ? null : x])) as T;
}
