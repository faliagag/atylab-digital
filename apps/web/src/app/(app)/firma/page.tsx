'use client';
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Plus, ShieldCheck, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { formatDateTime, formatDay } from '@atylab/validation';
import { api, uploadFile } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { MiniTable } from '@/features/common/detail';
import { ReasonDialog } from '@/features/users/reason-dialog';
import {
  CERT_LABEL,
  CERT_TONE,
  commonName,
  RESULT_LABEL,
  RESULT_TONE,
  type SignableReport,
  type SignerCertificate,
  type TrustAnchor,
} from '@/features/signatures/types';

function FilePick({
  label,
  accept,
  busy,
  onFile,
}: {
  label: string;
  accept: string;
  busy?: boolean;
  onFile: (f: File) => void;
}) {
  const ref = React.useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept={accept}
        className="hidden"
        aria-label={label}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = '';
        }}
      />
      <Button loading={busy} onClick={() => ref.current?.click()}>
        <Upload /> {label}
      </Button>
    </>
  );
}

function ReportsTab() {
  const { data } = useQuery({
    queryKey: ['signatures', 'reports'],
    queryFn: () => api<SignableReport[]>('/signatures/reports'),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Informes emitidos</CardTitle>
        <CardDescription>
          Abra un informe para descargar el PDF, firmarlo con su certificado y subir el PDF firmado.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <MiniTable
          rows={data ?? []}
          empty="No hay informes emitidos vigentes."
          rowHref={(r) => `/informes/${r.id}`}
          cols={[
            ['Informe', (r) => `${r.code} rev. ${r.revision}`],
            ['Cliente', (r) => r.workOrder.client.legalName],
            ['Emitido', (r) => formatDay(r.issuedAt)],
            [
              'Firmas',
              (r) =>
                r.signatures.length ? (
                  <span className="flex flex-wrap gap-1">
                    {r.signatures.map((s) => (
                      <Badge
                        key={s.sequence}
                        tone={RESULT_TONE[s.result]}
                        title={RESULT_LABEL[s.result]}
                      >
                        {s.signer.fullName}
                      </Badge>
                    ))}
                  </span>
                ) : (
                  <span className="text-muted">Sin firmas</span>
                ),
            ],
            [
              'Mi firma',
              (r) =>
                r.signedByMe ? <Badge tone="success">Firmado</Badge> : <Badge>Pendiente</Badge>,
            ],
          ]}
        />
      </CardContent>
    </Card>
  );
}

function CertificatesTab({ admin }: { admin: boolean }) {
  const { can, me } = useAuth();
  const qc = useQueryClient();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [dialog, setDialog] = React.useState<{
    kind: 'reject' | 'revoke';
    c: SignerCertificate;
  } | null>(null);
  const { data } = useQuery({
    queryKey: ['signatures', 'certificates'],
    queryFn: () => api<SignerCertificate[]>('/signatures/certificates'),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['signatures'] });
  const mine = (data ?? []).filter((c) => c.user.id === me?.id);
  const others = (data ?? []).filter((c) => c.user.id !== me?.id);
  async function register(f: File) {
    setBusy('reg');
    try {
      await uploadFile('/signatures/certificates', f, {});
      toast.success('Certificado registrado: queda pendiente de aprobación');
      await refresh();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(null);
    }
  }
  async function approve(c: SignerCertificate) {
    setBusy(c.id);
    try {
      await api(`/signatures/certificates/${c.id}/approve`, {
        method: 'POST',
        body: { version: c.version },
      });
      toast.success('Certificado aprobado');
      await refresh();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(null);
    }
  }
  const cols = (withUser: boolean) =>
    [
      ...(withUser ? [['Titular', (c: SignerCertificate) => c.user.fullName] as const] : []),
      ['Certificado', (c: SignerCertificate) => commonName(c.subject)],
      ['Emisor', (c: SignerCertificate) => commonName(c.issuer)],
      [
        'Vigencia',
        (c: SignerCertificate) => `${formatDay(c.validFrom)} al ${formatDay(c.validTo)}`,
      ],
      [
        'Estado',
        (c: SignerCertificate) => (
          <span title={c.reason ?? undefined}>
            <Badge tone={CERT_TONE[c.status]}>{CERT_LABEL[c.status]}</Badge>
          </span>
        ),
      ],
      [
        '',
        (c: SignerCertificate) => (
          <span className="flex justify-end gap-1">
            {admin && c.status === 'PENDIENTE' && c.user.id !== me?.id && (
              <>
                <Button size="sm" loading={busy === c.id} onClick={() => approve(c)}>
                  <Check /> Aprobar
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: 'reject', c })}>
                  <X /> Rechazar
                </Button>
              </>
            )}
            {c.status === 'APROBADO' && (admin || c.user.id === me?.id) && (
              <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: 'revoke', c })}>
                Revocar
              </Button>
            )}
          </span>
        ),
      ],
    ] as [string, (c: SignerCertificate) => React.ReactNode][];
  return (
    <div className="grid gap-4">
      {can('firma:firmar') && (
        <Card>
          <CardHeader>
            <CardTitle>Mis certificados de firma</CardTitle>
            <CardDescription>
              Suba sólo su certificado <strong>público</strong> (.cer, .crt o .pem), que puede
              exportar desde la aplicación de su proveedor. Nunca entregue su clave privada ni el
              archivo .pfx/.p12: la plataforma no los solicita ni los acepta. Otra persona aprueba
              el certificado antes de que pueda usarlo.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <FilePick
              label="Registrar certificado"
              accept=".cer,.crt,.pem,.der"
              busy={busy === 'reg'}
              onFile={register}
            />
            <MiniTable rows={mine} empty="No ha registrado certificados." cols={cols(false)} />
          </CardContent>
        </Card>
      )}
      {admin && (
        <Card>
          <CardHeader>
            <CardTitle>Certificados de las personas</CardTitle>
            <CardDescription>
              Sólo se aprueban certificados emitidos por una autoridad de confianza registrada.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <MiniTable rows={others} empty="No hay certificados registrados." cols={cols(true)} />
          </CardContent>
        </Card>
      )}
      <ReasonDialog
        open={!!dialog}
        onOpenChange={(o) => !o && setDialog(null)}
        title={dialog?.kind === 'reject' ? 'Rechazar certificado' : 'Revocar certificado'}
        description={
          dialog?.kind === 'revoke'
            ? 'El certificado no podrá volver a usarse para firmar en la plataforma. Las firmas ya validadas se conservan.'
            : 'El titular verá el motivo.'
        }
        confirmLabel={dialog?.kind === 'reject' ? 'Rechazar' : 'Revocar'}
        danger
        onConfirm={async (reason) => {
          if (!dialog) return;
          try {
            await api(`/signatures/certificates/${dialog.c.id}/${dialog.kind}`, {
              method: 'POST',
              body: { reason, version: dialog.c.version },
            });
            toast.success(
              dialog.kind === 'reject' ? 'Certificado rechazado' : 'Certificado revocado',
            );
            setDialog(null);
            await refresh();
          } catch (e) {
            toastError(e);
          }
        }}
      />
    </div>
  );
}

function AnchorsTab({ admin }: { admin: boolean }) {
  const qc = useQueryClient();
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState('');
  const [file, setFile] = React.useState<File | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const { data } = useQuery({
    queryKey: ['signatures', 'anchors'],
    queryFn: () => api<TrustAnchor[]>('/signatures/trust-anchors'),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['signatures'] });
  async function toggle(a: TrustAnchor) {
    setBusy(a.id);
    try {
      await api(`/signatures/trust-anchors/${a.id}`, {
        method: 'PATCH',
        body: { active: !a.active, version: a.version },
      });
      await refresh();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(null);
    }
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Autoridades de confianza</CardTitle>
        <CardDescription>
          Certificados públicos (raíz o intermedios) de los prestadores de servicios de
          certificación acreditados que usa el laboratorio. Una firma sólo se declara válida si su
          certificado proviene de una autoridad activa de esta lista. Obténgalos desde la fuente
          oficial del prestador.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {admin && (
          <Button onClick={() => setOpen(true)}>
            <Plus /> Agregar autoridad
          </Button>
        )}
        <MiniTable
          rows={data ?? []}
          empty="No hay autoridades registradas: ninguna firma podrá declararse válida."
          cols={[
            ['Nombre', (a) => a.name],
            ['Sujeto', (a) => commonName(a.subject)],
            ['Vigencia', (a) => `${formatDay(a.validFrom)} al ${formatDay(a.validTo)}`],
            [
              'Huella SHA-256',
              (a) => <span className="break-all font-mono text-[11px]">{a.fingerprint}</span>,
            ],
            [
              'Estado',
              (a) => (a.active ? <Badge tone="success">Activa</Badge> : <Badge>Desactivada</Badge>),
            ],
            [
              '',
              (a) =>
                admin ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={busy === a.id}
                    onClick={() => toggle(a)}
                  >
                    {a.active ? 'Desactivar' : 'Activar'}
                  </Button>
                ) : null,
            ],
          ]}
        />
      </CardContent>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          title="Agregar autoridad de confianza"
          description="Archivo .cer, .crt o .pem con el certificado público de la autoridad (CA)."
        >
          <div className="space-y-4">
            <Field label="Nombre" htmlFor="ta-name">
              <Input id="ta-name" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="Certificado" htmlFor="ta-file">
              <Input
                id="ta-file"
                type="file"
                accept=".cer,.crt,.pem,.der"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button
              loading={busy === 'add'}
              disabled={!file || name.trim().length < 3}
              onClick={async () => {
                setBusy('add');
                try {
                  await uploadFile('/signatures/trust-anchors', file!, { name: name.trim() });
                  toast.success('Autoridad registrada');
                  setOpen(false);
                  setName('');
                  setFile(null);
                  await refresh();
                } catch (e) {
                  toastError(e);
                } finally {
                  setBusy(null);
                }
              }}
            >
              Agregar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

export default function SignaturePage() {
  const { can } = useAuth();
  const admin = can('firma:administrar', 'global');
  return (
    <RequirePermission code="firma:ver">
      <PageHeader
        title="Firma electrónica"
        description="Cada persona firma con su propio certificado de firma electrónica avanzada. La plataforma valida las firmas; nunca firma por usted ni guarda claves privadas."
      />
      <Tabs defaultValue="informes">
        <TabsList className="mb-4">
          <TabsTrigger value="informes">Informes</TabsTrigger>
          <TabsTrigger value="certificados">Certificados</TabsTrigger>
          <TabsTrigger value="autoridades">
            <ShieldCheck className="mr-1 size-4" /> Autoridades
          </TabsTrigger>
        </TabsList>
        <TabsContent value="informes">
          <ReportsTab />
        </TabsContent>
        <TabsContent value="certificados">
          <CertificatesTab admin={admin} />
        </TabsContent>
        <TabsContent value="autoridades">
          <AnchorsTab admin={admin} />
        </TabsContent>
      </Tabs>
      <p className="mt-6 text-xs text-muted">
        Última actualización de la vista: {formatDateTime(new Date())}
      </p>
    </RequirePermission>
  );
}
