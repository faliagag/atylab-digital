'use client';
import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { ShieldCheck } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import type { Me } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';

const loginSchema = z.object({
  email: z.string().trim().email('Correo electrónico inválido'),
  password: z.string().min(1, 'Ingrese su contraseña'),
});
const mfaSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(
      /^(\d{6}|[A-Za-z0-9]{4}-[A-Za-z0-9]{4})$/,
      'Ingrese el código de 6 dígitos o un código de recuperación',
    ),
});

type LoginResponse = { mfaRequired: true; mfaToken: string } | { mfaRequired: false; user: Me };

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const [error, setError] = React.useState<string | null>(
    params.get('portal')
      ? 'Las cuentas de clientes deben ingresar por el portal de clientes.'
      : null,
  );
  const [mfaToken, setMfaToken] = React.useState<string | null>(null);

  const loginForm = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema) });
  const mfaForm = useForm<z.infer<typeof mfaSchema>>({ resolver: zodResolver(mfaSchema) });

  function done(user: Me) {
    qc.setQueryData(['me'], user);
    router.replace(user.mustChangePassword ? '/cambiar-clave' : '/inicio');
  }

  async function onLogin(values: z.infer<typeof loginSchema>) {
    setError(null);
    try {
      const r = await api<LoginResponse>('/auth/login', { method: 'POST', body: values });
      if (r.mfaRequired) setMfaToken(r.mfaToken);
      else done(r.user);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No fue posible conectar con el servidor');
    }
  }

  async function onMfa(values: z.infer<typeof mfaSchema>) {
    setError(null);
    try {
      const r = await api<LoginResponse>('/auth/mfa/verify', {
        method: 'POST',
        body: { mfaToken, code: values.code.toUpperCase() },
      });
      if (!r.mfaRequired) done(r.user);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No fue posible conectar con el servidor');
      if (e instanceof ApiError && /expir/i.test(e.message)) setMfaToken(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold text-primary">
          {mfaToken ? 'Verificación en dos pasos' : 'Iniciar sesión'}
        </h2>
        <p className="mt-1 text-sm text-muted">
          {mfaToken
            ? 'Ingrese el código de su aplicación autenticadora.'
            : 'Ingrese con su cuenta institucional de ATYLAB.'}
        </p>
      </div>
      {error && (
        <div
          role="alert"
          className="rounded-md border border-danger/30 bg-red-50 px-3 py-2 text-sm text-danger"
        >
          {error}
        </div>
      )}
      {!mfaToken ? (
        <form onSubmit={loginForm.handleSubmit(onLogin)} className="space-y-4" noValidate>
          <Field
            label="Correo electrónico"
            htmlFor="email"
            error={loginForm.formState.errors.email?.message}
          >
            <Input
              id="email"
              type="email"
              autoComplete="username"
              autoFocus
              {...loginForm.register('email')}
              aria-invalid={!!loginForm.formState.errors.email}
            />
          </Field>
          <Field
            label="Contraseña"
            htmlFor="password"
            error={loginForm.formState.errors.password?.message}
          >
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              {...loginForm.register('password')}
              aria-invalid={!!loginForm.formState.errors.password}
            />
          </Field>
          <Button type="submit" className="w-full" loading={loginForm.formState.isSubmitting}>
            Ingresar
          </Button>
          <p className="text-center text-xs text-muted">
            ¿Olvidó su contraseña? Solicite el restablecimiento al administrador de la plataforma.
          </p>
        </form>
      ) : (
        <form onSubmit={mfaForm.handleSubmit(onMfa)} className="space-y-4" noValidate>
          <Field
            label="Código de verificación"
            htmlFor="code"
            error={mfaForm.formState.errors.code?.message}
            hint="Si perdió su teléfono, use uno de sus códigos de recuperación (XXXX-XXXX)."
          >
            <Input
              id="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              {...mfaForm.register('code')}
            />
          </Field>
          <Button type="submit" className="w-full" loading={mfaForm.formState.isSubmitting}>
            <ShieldCheck /> Verificar
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="w-full"
            onClick={() => setMfaToken(null)}
          >
            Volver
          </Button>
        </form>
      )}
    </div>
  );
}

export default function LoginPage() {
  return (
    <React.Suspense>
      <LoginForm />
    </React.Suspense>
  );
}
