'use client';
import * as React from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Copy, Monitor, ShieldCheck, ShieldOff } from 'lucide-react';
import { formatDateTime, formatRut } from '@atylab/validation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import { PageHeader } from '@/components/layout/app-shell';
import { ChangePasswordForm } from '@/components/forms/change-password-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

function MfaCard() {
  const { me } = useAuth();
  const qc = useQueryClient();
  const [setup, setSetup] = React.useState<{ secret: string; qrDataUrl: string } | null>(null);
  const [code, setCode] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [recovery, setRecovery] = React.useState<string[] | null>(null);
  const [disabling, setDisabling] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Autenticación de dos factores{' '}
          {me?.mfaEnabled ? (
            <Badge tone="success">Activa</Badge>
          ) : (
            <Badge tone="warning">Inactiva</Badge>
          )}
        </CardTitle>
        <CardDescription>
          Use una aplicación autenticadora (Google Authenticator, Microsoft Authenticator, FreeOTP u
          otra compatible con TOTP).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!me?.mfaEnabled && !setup && (
          <Button
            loading={busy}
            onClick={() =>
              run(async () => setSetup(await api('/auth/mfa/setup', { method: 'POST' })))
            }
          >
            <ShieldCheck /> Configurar MFA
          </Button>
        )}
        {setup && (
          <div className="grid gap-4 sm:grid-cols-[220px_1fr]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={setup.qrDataUrl}
              alt="Código QR para la aplicación autenticadora"
              className="rounded border border-border"
            />
            <div className="space-y-3">
              <p className="text-sm">
                1. Escanee el código QR. Si no puede, ingrese manualmente esta clave:
              </p>
              <code className="block break-all rounded bg-background p-2 text-xs">
                {setup.secret}
              </code>
              <Field
                label="2. Ingrese el código de 6 dígitos que muestra la aplicación"
                htmlFor="mfa-code"
              >
                <Input
                  id="mfa-code"
                  inputMode="numeric"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                />
              </Field>
              <Button
                disabled={code.length !== 6}
                loading={busy}
                onClick={() =>
                  run(async () => {
                    const r = await api<{ recoveryCodes: string[] }>('/auth/mfa/enable', {
                      method: 'POST',
                      body: { code },
                    });
                    setRecovery(r.recoveryCodes);
                    setSetup(null);
                    setCode('');
                    await qc.invalidateQueries({ queryKey: ['me'] });
                  })
                }
              >
                Activar
              </Button>
            </div>
          </div>
        )}
        {me?.mfaEnabled && !disabling && (
          <Button variant="outline" onClick={() => setDisabling(true)}>
            <ShieldOff /> Desactivar MFA
          </Button>
        )}
        {disabling && (
          <div className="grid max-w-md gap-3">
            <Field label="Contraseña" htmlFor="dpw">
              <Input
                id="dpw"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
            <Field label="Código actual" htmlFor="dcode">
              <Input
                id="dcode"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              />
            </Field>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setDisabling(false)}>
                Cancelar
              </Button>
              <Button
                variant="danger"
                loading={busy}
                disabled={!password || code.length !== 6}
                onClick={() =>
                  run(async () => {
                    await api('/auth/mfa/disable', { method: 'POST', body: { password, code } });
                    toast.success('MFA desactivado');
                    setDisabling(false);
                    setPassword('');
                    setCode('');
                    await qc.invalidateQueries({ queryKey: ['me'] });
                  })
                }
              >
                Desactivar
              </Button>
            </div>
          </div>
        )}
      </CardContent>
      <Dialog open={!!recovery} onOpenChange={(o) => !o && setRecovery(null)}>
        <DialogContent
          title="Códigos de recuperación"
          description="Guárdelos en un lugar seguro. Cada código sirve una sola vez si pierde su teléfono. No se volverán a mostrar."
        >
          <div className="grid grid-cols-2 gap-2 rounded-md bg-background p-3 font-mono text-sm">
            {recovery?.map((c) => (
              <span key={c}>{c}</span>
            ))}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={async () => {
                await navigator.clipboard.writeText(recovery?.join('\n') ?? '');
                toast.success('Copiados');
              }}
            >
              <Copy /> Copiar
            </Button>
            <Button onClick={() => setRecovery(null)}>Los guardé</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function SessionsCard() {
  const qc = useQueryClient();
  const { data = [] } = useQuery({
    queryKey: ['my-sessions'],
    queryFn: () =>
      api<
        {
          id: string;
          ip: string | null;
          userAgent: string | null;
          lastUsedAt: string;
          createdAt: string;
          current: boolean;
        }[]
      >('/auth/sessions'),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Sesiones abiertas</CardTitle>
        <CardDescription>Cierre las sesiones que no reconozca.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-border rounded-md border border-border text-sm">
          {data.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <Monitor className="size-4 shrink-0 text-muted" />
                <div className="min-w-0">
                  <div className="truncate">{s.userAgent ?? 'Navegador desconocido'}</div>
                  <div className="text-xs text-muted">
                    IP {s.ip ?? '—'} · inicio {formatDateTime(s.createdAt)} · último uso{' '}
                    {formatDateTime(s.lastUsedAt)}
                  </div>
                </div>
              </div>
              {s.current ? (
                <Badge tone="success">Sesión actual</Badge>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    try {
                      await api(`/auth/sessions/${s.id}`, { method: 'DELETE' });
                      toast.success('Sesión cerrada');
                      await qc.invalidateQueries({ queryKey: ['my-sessions'] });
                    } catch (e) {
                      toastError(e);
                    }
                  }}
                >
                  Cerrar
                </Button>
              )}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function AccountContent() {
  const { me } = useAuth();
  const params = useSearchParams();
  return (
    <>
      <PageHeader
        title="Mi cuenta"
        description="Datos personales, seguridad de acceso y sesiones."
      />
      <Tabs defaultValue={params.get('tab') ?? 'perfil'}>
        <TabsList className="mb-4">
          <TabsTrigger value="perfil">Perfil</TabsTrigger>
          <TabsTrigger value="seguridad">Seguridad</TabsTrigger>
          <TabsTrigger value="sesiones">Sesiones</TabsTrigger>
        </TabsList>
        <TabsContent value="perfil">
          <Card>
            <CardContent className="grid gap-4 p-5 sm:grid-cols-2">
              {[
                ['Nombre', me?.fullName],
                ['Correo', me?.email],
                ['RUT', me?.rut ? formatRut(me.rut) : '—'],
                ['Cargo', me?.position ?? '—'],
                ['Organización', me?.organization.legalName],
                ['Sucursales', me?.branches.map((b) => b.name).join(', ') || '—'],
                ['Roles', me?.roles.map((r) => r.name).join(', ')],
                ['Último ingreso', me?.lastLoginAt ? formatDateTime(me.lastLoginAt) : '—'],
              ].map(([k, v]) => (
                <div key={k}>
                  <div className="text-xs text-muted">{k}</div>
                  <div className="text-sm font-medium">{v}</div>
                </div>
              ))}
              <p className="text-xs text-muted sm:col-span-2">
                Para modificar sus datos personales, solicítelo al administrador de la plataforma.
              </p>
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="seguridad" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Cambiar contraseña</CardTitle>
              <CardDescription>
                Al cambiarla se cerrarán sus otras sesiones abiertas.
              </CardDescription>
            </CardHeader>
            <CardContent className="max-w-md">
              <ChangePasswordForm onDone={() => toast.success('Contraseña actualizada')} />
            </CardContent>
          </Card>
          <MfaCard />
        </TabsContent>
        <TabsContent value="sesiones">
          <SessionsCard />
        </TabsContent>
      </Tabs>
    </>
  );
}

export default function AccountPage() {
  return (
    <React.Suspense>
      <AccountContent />
    </React.Suspense>
  );
}
