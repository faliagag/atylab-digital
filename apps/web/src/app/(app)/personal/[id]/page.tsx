'use client';
import * as React from 'react';
import { useParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { GraduationCap, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { formatDay } from '@atylab/validation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/misc';
import { BackLink, Facts, MiniTable } from '@/features/common/detail';
import { EntityForm, emptyToNull, type FieldSpec } from '@/features/common/entity-form';
import { StatusPill } from '@/features/commercial/status';
import { ReasonDialog } from '@/features/users/reason-dialog';
import type { Authorization } from '@/features/equipment/types';

interface Person {
  id: string;
  fullName: string;
  email: string;
  status: string;
  branches: { id: string; name: string }[];
  roles: string[];
  authorizations: Authorization[];
  trainings: {
    id: string;
    title: string;
    provider: string | null;
    completedAt: string;
    hours: string | null;
    notes: string | null;
    recordedBy: { fullName: string } | null;
  }[];
}
type Action = 'suspend' | 'reactivate' | 'revoke';
const ACTION_TEXT: Record<Action, [string, string, string]> = {
  suspend: [
    'Suspender autorización',
    'Mientras esté suspendida no podrá ejecutar el método.',
    'Suspender',
  ],
  reactivate: [
    'Reactivar autorización',
    'Vuelve a habilitar la ejecución del método.',
    'Reactivar',
  ],
  revoke: [
    'Revocar autorización',
    'La revocación es definitiva; una nueva autorización requiere nueva evidencia.',
    'Revocar',
  ],
};

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Santiago' });

const grantSchema = z
  .object({
    methodId: z.string().min(1, 'Seleccione el método'),
    basis: z.string().trim().min(10, 'Describa la evidencia (al menos 10 caracteres)').max(2000),
    authorizedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Seleccione la fecha'),
    validUntil: z.string(),
  })
  .refine((v) => !v.validUntil || v.validUntil >= v.authorizedAt, {
    path: ['validUntil'],
    message: 'La vigencia no puede ser anterior a la autorización',
  });
const trainingSchema = z.object({
  title: z.string().trim().min(3, 'Mínimo 3 caracteres').max(200),
  provider: z.string().trim().max(200),
  completedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Seleccione la fecha'),
  hours: z
    .string()
    .trim()
    .regex(/^(\d{1,4}([.,]\d)?)?$/, 'Número con hasta un decimal'),
  notes: z.string().trim().max(1000),
});
const TRAINING_FIELDS: FieldSpec<z.input<typeof trainingSchema>>[] = [
  { name: 'title', label: 'Curso o actividad', full: true },
  { name: 'provider', label: 'Entidad' },
  { name: 'completedAt', label: 'Fecha de término', type: 'date' },
  { name: 'hours', label: 'Horas', placeholder: '8' },
  { name: 'notes', label: 'Observaciones', type: 'textarea', full: true },
];

export default function PersonDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { can, me } = useAuth();
  const qc = useQueryClient();
  const [dialog, setDialog] = React.useState<'grant' | 'training' | null>(null);
  const [acting, setActing] = React.useState<{ a: Authorization; action: Action } | null>(null);
  const { data: p } = useQuery({
    queryKey: ['personnel', id],
    queryFn: () => api<Person>(`/personnel/${id}`),
  });
  const methods = useQuery({
    queryKey: ['personnel', 'matrix'],
    queryFn: () =>
      api<{ methods: { id: string; code: string; name: string }[] }>('/personnel/matrix'),
    enabled: dialog === 'grant',
  });
  async function send(path: string, body: object, ok: string) {
    try {
      await api(path, { method: 'POST', body });
      toast.success(ok);
      setDialog(null);
      await qc.invalidateQueries({ queryKey: ['personnel'] });
      return true;
    } catch (e) {
      toastError(e);
      return false;
    }
  }
  if (!p) return <Skeleton className="h-64" />;
  const self = me?.id === p.id;
  const canGrant = can('personal:aprobar', 'global');
  const taken = new Set(
    p.authorizations.filter((a) => a.status !== 'REVOCADA').map((a) => a.method.id),
  );
  const grantFields: FieldSpec<z.input<typeof grantSchema>>[] = [
    {
      name: 'methodId',
      label: 'Método de ensayo',
      type: 'select',
      full: true,
      options: [
        { value: '', label: 'Seleccione…' },
        ...(methods.data?.methods ?? [])
          .filter((m) => !taken.has(m.id))
          .map((m) => ({ value: m.id, label: `${m.code} · ${m.name}` })),
      ],
    },
    {
      name: 'basis',
      label: 'Evidencia de competencia',
      type: 'textarea',
      full: true,
      hint: 'Formación, ensayos supervisados, comparación de resultados u otra evidencia',
    },
    { name: 'authorizedAt', label: 'Fecha de autorización', type: 'date' },
    {
      name: 'validUntil',
      label: 'Vigente hasta',
      type: 'date',
      hint: 'Vacío: hasta su revocación',
    },
  ];
  return (
    <RequirePermission code="personal:ver">
      <BackLink href="/personal">Personal y competencias</BackLink>
      <PageHeader
        title={p.fullName}
        description={p.email}
        actions={
          <>
            {can('personal:crear') && (
              <Button variant="outline" onClick={() => setDialog('training')}>
                <GraduationCap /> Registrar formación
              </Button>
            )}
            {canGrant && (
              <Button
                disabled={self}
                title={self ? 'Otra persona debe otorgar sus autorizaciones' : undefined}
                onClick={() => setDialog('grant')}
              >
                <ShieldCheck /> Autorizar método
              </Button>
            )}
          </>
        }
      />
      <div className="grid gap-4">
        <Card>
          <CardContent className="pt-5">
            <Facts
              items={[
                ['Usuario', <StatusPill key="s" status={p.status} />],
                ['Sucursales', p.branches.map((b) => b.name).join(', ')],
                ['Roles', p.roles.join(', ')],
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Autorizaciones por método</CardTitle>
          </CardHeader>
          <CardContent>
            <MiniTable
              rows={p.authorizations}
              empty="Sin autorizaciones. No puede ejecutar ensayos mientras el laboratorio exija autorización."
              cols={[
                ['Método', (a) => `${a.method.code} · ${a.method.name}`],
                ['Estado', (a) => <StatusPill status={a.status} />],
                ['Desde', (a) => formatDay(a.authorizedAt)],
                ['Hasta', (a) => formatDay(a.validUntil) || 'Indefinida'],
                [
                  'Evidencia',
                  (a) => (
                    <span className="text-xs">
                      {a.basis}
                      <span className="block text-muted">
                        Otorgó {a.grantedBy?.fullName ?? '—'}
                        {a.revokeReason ? ` · ${a.revokeReason}` : ''}
                      </span>
                    </span>
                  ),
                ],
                [
                  '',
                  (a) =>
                    canGrant &&
                    a.status !== 'REVOCADA' && (
                      <span className="flex justify-end gap-1">
                        {a.status === 'VIGENTE' ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setActing({ a, action: 'suspend' })}
                          >
                            Suspender
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={self}
                            onClick={() => setActing({ a, action: 'reactivate' })}
                          >
                            Reactivar
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setActing({ a, action: 'revoke' })}
                        >
                          Revocar
                        </Button>
                      </span>
                    ),
                  'text-right',
                ],
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Formación</CardTitle>
          </CardHeader>
          <CardContent>
            <MiniTable
              rows={p.trainings}
              empty="Sin formación registrada."
              cols={[
                ['Curso', (t) => <span className="font-medium">{t.title}</span>],
                ['Entidad', (t) => t.provider ?? '—'],
                ['Término', (t) => formatDay(t.completedAt)],
                ['Horas', (t) => (t.hours ? String(t.hours).replace('.', ',') : '—')],
                ['Observaciones', (t) => t.notes ?? '—'],
              ]}
            />
          </CardContent>
        </Card>
      </div>
      <Dialog open={dialog === 'grant'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent
          wide
          title="Autorizar método de ensayo"
          description={`${p.fullName} podrá ejecutar el método mientras la autorización esté vigente.`}
        >
          <EntityForm
            key={methods.data?.methods.length ?? 0}
            schema={grantSchema}
            fields={grantFields}
            defaultValues={{ methodId: '', basis: '', authorizedAt: today(), validUntil: '' }}
            onCancel={() => setDialog(null)}
            submitLabel="Autorizar"
            onSubmit={async (v) => {
              const body: Record<string, unknown> = { ...v, userId: p.id };
              if (!v.validUntil) delete body.validUntil;
              await send('/personnel/authorizations', body, 'Autorización otorgada');
            }}
          />
        </DialogContent>
      </Dialog>
      <Dialog open={dialog === 'training'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent wide title="Registrar formación">
          <EntityForm
            schema={trainingSchema}
            fields={TRAINING_FIELDS}
            defaultValues={{ title: '', provider: '', completedAt: today(), hours: '', notes: '' }}
            onCancel={() => setDialog(null)}
            submitLabel="Registrar"
            onSubmit={async (v) => {
              const body: Record<string, unknown> = emptyToNull({
                ...v,
                hours: v.hours.replace(',', '.'),
              });
              if (body.hours === null) delete body.hours;
              await send('/personnel/trainings', { ...body, userId: p.id }, 'Formación registrada');
            }}
          />
        </DialogContent>
      </Dialog>
      {acting && (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setActing(null)}
          title={ACTION_TEXT[acting.action][0]}
          description={`${acting.a.method.code}. ${ACTION_TEXT[acting.action][1]}`}
          confirmLabel={ACTION_TEXT[acting.action][2]}
          danger={acting.action === 'revoke'}
          onConfirm={async (reason) => {
            const ok = await send(
              `/personnel/authorizations/${acting.a.id}/${acting.action}`,
              { reason, version: acting.a.version },
              'Autorización actualizada',
            );
            if (ok) setActing(null);
          }}
        />
      )}
    </RequirePermission>
  );
}
