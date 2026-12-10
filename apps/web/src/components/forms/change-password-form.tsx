'use client';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { checkPassword, PASSWORD_POLICY } from '@atylab/validation';
import { api } from '@/lib/api';
import { toastError } from '@/lib/errors';
import { Button } from '../ui/button';
import { Field, Input } from '../ui/input';

const schema = z
  .object({
    currentPassword: z.string().min(1, 'Ingrese su contraseña actual'),
    newPassword: z.string().superRefine((v, ctx) => {
      const r = checkPassword(v);
      if (!r.valid) ctx.addIssue({ code: 'custom', message: r.errors.join(' · ') });
    }),
    confirm: z.string(),
  })
  .refine((d) => d.newPassword === d.confirm, {
    path: ['confirm'],
    message: 'Las contraseñas no coinciden',
  });

export function ChangePasswordForm({ onDone }: { onDone: () => void }) {
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  const e = form.formState.errors;
  async function submit(v: z.infer<typeof schema>) {
    try {
      await api('/auth/change-password', {
        method: 'POST',
        body: { currentPassword: v.currentPassword, newPassword: v.newPassword },
      });
      form.reset();
      onDone();
    } catch (err) {
      toastError(err);
    }
  }
  return (
    <form onSubmit={form.handleSubmit(submit)} className="space-y-4" noValidate>
      <Field label="Contraseña actual" htmlFor="cp" error={e.currentPassword?.message}>
        <Input
          id="cp"
          type="password"
          autoComplete="current-password"
          {...form.register('currentPassword')}
        />
      </Field>
      <Field
        label="Nueva contraseña"
        htmlFor="np"
        error={e.newPassword?.message}
        hint={`Mínimo ${PASSWORD_POLICY.minLength} caracteres, con mayúscula, minúscula, número y símbolo.`}
      >
        <Input
          id="np"
          type="password"
          autoComplete="new-password"
          {...form.register('newPassword')}
        />
      </Field>
      <Field label="Confirmar nueva contraseña" htmlFor="cf" error={e.confirm?.message}>
        <Input id="cf" type="password" autoComplete="new-password" {...form.register('confirm')} />
      </Field>
      <Button type="submit" loading={form.formState.isSubmitting}>
        Cambiar contraseña
      </Button>
    </form>
  );
}
