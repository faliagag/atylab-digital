'use client';
import * as React from 'react';
import { useParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ClipboardCheck, Pencil, Power, Wrench, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { formatDateTime, formatDay } from '@atylab/validation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, NativeSelect, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { BackLink, Facts, MiniTable } from '@/features/common/detail';
import { StatusPill } from '@/features/commercial/status';
import { ReasonDialog } from '@/features/users/reason-dialog';
import { EquipmentForm } from '@/features/equipment/equipment-form';
import { FitnessBadge } from '@/features/equipment/fitness-badge';
import {
  CalibrationForm,
  MaintenanceForm,
  VerificationForm,
} from '@/features/equipment/record-forms';
import type { Calibration, EquipmentDetail } from '@/features/equipment/types';

type DialogKind = 'edit' | 'status' | 'calibration' | 'verification' | 'maintenance' | null;

export default function EquipmentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { can, me } = useAuth();
  const qc = useQueryClient();
  const [dialog, setDialog] = React.useState<DialogKind>(null);
  const [cancelling, setCancelling] = React.useState<Calibration | null>(null);
  const { data: e } = useQuery({
    queryKey: ['equipment', id],
    queryFn: () => api<EquipmentDetail>(`/equipment/${id}`),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['equipment'] });
  async function send(path: string, body: object, ok: string, method: 'POST' | 'PATCH' = 'POST') {
    try {
      await api(path, { method, body });
      toast.success(ok);
      setDialog(null);
      await refresh();
      return true;
    } catch (err) {
      toastError(err);
      return false;
    }
  }
  if (!e) return <Skeleton className="h-64" />;
  const retired = e.status === 'DADO_DE_BAJA';
  const pending = e.calibrations.filter((c) => c.status === 'REGISTRADA');
  return (
    <RequirePermission code="equipos:ver">
      <BackLink href="/equipos">Equipos</BackLink>
      <PageHeader
        title={e.name}
        description={`${e.code} · ${e.category}`}
        actions={
          !retired && (
            <>
              {can('calibraciones:crear') && e.requiresCalibration && (
                <Button variant="outline" onClick={() => setDialog('calibration')}>
                  <ClipboardCheck /> Calibración
                </Button>
              )}
              {can('calibraciones:crear') && e.requiresVerification && (
                <Button variant="outline" onClick={() => setDialog('verification')}>
                  <CheckCircle2 /> Verificación
                </Button>
              )}
              {can('equipos:editar') && (
                <>
                  <Button variant="outline" onClick={() => setDialog('maintenance')}>
                    <Wrench /> Mantenimiento
                  </Button>
                  <Button variant="outline" onClick={() => setDialog('status')}>
                    <Power /> Estado
                  </Button>
                  <Button onClick={() => setDialog('edit')}>
                    <Pencil /> Editar
                  </Button>
                </>
              )}
            </>
          )
        }
      />
      <div className="grid gap-4">
        <Card className={e.fitness.apto ? '' : 'border-danger/40'}>
          <CardContent className="flex flex-wrap items-start gap-3 pt-5">
            <FitnessBadge fitness={e.fitness} />
            {e.fitness.apto ? (
              <p className="text-sm">
                Puede usarse en ensayos.
                {e.fitness.calibrationDueAt &&
                  ` Calibración vigente hasta el ${formatDay(e.fitness.calibrationDueAt)}.`}
                {e.fitness.verificationDueAt &&
                  ` Próxima verificación el ${formatDay(e.fitness.verificationDueAt)}.`}
              </p>
            ) : (
              <ul className="list-inside list-disc text-sm text-danger">
                {e.fitness.motivos.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <Facts
              items={[
                ['Estado', <StatusPill key="s" status={e.status} />],
                ['Motivo del estado', e.statusReason],
                ['Marca / modelo', [e.brand, e.model].filter(Boolean).join(' · ')],
                ['N° de serie', e.serialNumber],
                ['Rango de medición', e.measuringRange],
                ['Resolución', e.resolution],
                ['Sucursal', e.branch?.name],
                ['Ubicación', e.location],
                ['Responsable', e.responsible?.fullName],
                [
                  'Calibración',
                  e.requiresCalibration
                    ? `Requerida${e.calibrationIntervalDays ? `, cada ${e.calibrationIntervalDays} días` : ''}`
                    : 'No requerida',
                ],
                [
                  'Verificación intermedia',
                  e.requiresVerification
                    ? `Cada ${e.verificationIntervalDays} días`
                    : 'No requerida',
                ],
                ['Próximo mantenimiento', formatDay(e.nextMaintenanceAt)],
                ['Criterio de aceptación', e.acceptanceCriteria],
                ['Observaciones', e.notes],
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>
              Calibraciones{' '}
              {pending.length > 0 && <Badge tone="warning">{pending.length} por aprobar</Badge>}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <MiniTable
              rows={e.calibrations}
              empty="Sin calibraciones registradas."
              cols={[
                ['Certificado', (c) => <span className="font-medium">{c.certificateNumber}</span>],
                ['Laboratorio', (c) => c.provider],
                ['Fecha', (c) => formatDay(c.calibratedAt)],
                ['Vence', (c) => formatDay(c.dueAt)],
                ['Resultado', (c) => <StatusPill status={c.result} />],
                [
                  'Estado',
                  (c) => (
                    <span title={c.cancelReason ?? c.evaluation ?? undefined}>
                      <StatusPill status={c.status} />
                    </span>
                  ),
                ],
                [
                  'Registro / aprobación',
                  (c) => (
                    <span className="text-xs text-muted">
                      {c.recordedBy?.fullName} · {formatDateTime(c.recordedAt)}
                      {c.approvedBy && (
                        <>
                          <br />
                          Aprobó {c.approvedBy.fullName} · {formatDateTime(c.approvedAt)}
                        </>
                      )}
                    </span>
                  ),
                ],
                [
                  '',
                  (c) =>
                    c.status === 'REGISTRADA' && (
                      <span className="flex justify-end gap-1">
                        {can('calibraciones:aprobar') && (
                          <Button
                            size="sm"
                            disabled={c.recordedBy?.id === me?.id}
                            title={
                              c.recordedBy?.id === me?.id
                                ? 'La aprueba una persona distinta de quien la registró'
                                : undefined
                            }
                            onClick={() =>
                              send(
                                `/calibrations/${c.id}/approve`,
                                { version: c.version },
                                'Calibración aprobada',
                              )
                            }
                          >
                            Aprobar
                          </Button>
                        )}
                        {can('calibraciones:anular') && (
                          <Button size="sm" variant="ghost" onClick={() => setCancelling(c)}>
                            <XCircle /> Anular
                          </Button>
                        )}
                      </span>
                    ),
                  'text-right',
                ],
              ]}
            />
          </CardContent>
        </Card>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Verificaciones intermedias</CardTitle>
            </CardHeader>
            <CardContent>
              <MiniTable
                rows={e.verifications}
                empty="Sin verificaciones."
                cols={[
                  ['Fecha', (v) => formatDay(v.performedAt)],
                  ['Resultado', (v) => <StatusPill status={v.result} />],
                  ['Próxima', (v) => formatDay(v.nextDueAt) || '—'],
                  [
                    'Detalle',
                    (v) => (
                      <span className="text-xs">
                        {v.details}
                        <span className="block text-muted">{v.performedBy?.fullName}</span>
                      </span>
                    ),
                  ],
                ]}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Mantenimientos</CardTitle>
            </CardHeader>
            <CardContent>
              <MiniTable
                rows={e.maintenances}
                empty="Sin mantenimientos."
                cols={[
                  ['Fecha', (m) => formatDay(m.performedAt)],
                  ['Tipo', (m) => <StatusPill status={m.type} />],
                  [
                    'Trabajo',
                    (m) => (
                      <span className="text-xs">
                        {m.description}
                        <span className="block text-muted">{m.performedBy}</span>
                      </span>
                    ),
                  ],
                  ['Próximo', (m) => formatDay(m.nextDueAt) || '—'],
                ]}
              />
            </CardContent>
          </Card>
        </div>
        <Card>
          <CardHeader>
            <CardTitle>Uso en ensayos (últimos 20)</CardTitle>
          </CardHeader>
          <CardContent>
            <MiniTable
              rows={e.usage}
              empty="Aún no se ha usado en ensayos."
              rowHref={(u) => `/ensayos/${u.testRun.id}`}
              cols={[
                ['Ensayo', (u) => u.testRun.code],
                ['Muestra', (u) => u.testRun.sample.code],
                ['Registrado', (u) => formatDateTime(u.testRun.recordedAt) || '—'],
                ['Calibración vigente hasta', (u) => formatDay(u.calibrationDueAt) || '—'],
                ['Estado', (u) => <StatusPill status={u.testRun.status} />],
              ]}
            />
          </CardContent>
        </Card>
      </div>

      <Dialog open={dialog === 'edit'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent wide title="Editar equipo">
          <EquipmentForm
            initial={e}
            onCancel={() => setDialog(null)}
            onSubmit={(v) =>
              send(`/equipment/${id}`, { ...v, version: e.version }, 'Equipo actualizado', 'PATCH')
            }
          />
        </DialogContent>
      </Dialog>
      <Dialog open={dialog === 'calibration'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent
          wide
          title="Registrar calibración"
          description="Queda por aprobar: otra persona revisa el certificado antes de que el equipo se considere calibrado."
        >
          <CalibrationForm
            onCancel={() => setDialog(null)}
            onSubmit={(v) => send(`/equipment/${id}/calibrations`, v, 'Calibración registrada')}
          />
        </DialogContent>
      </Dialog>
      <Dialog open={dialog === 'verification'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent
          wide
          title="Registrar verificación intermedia"
          description="Un resultado no conforme deja el equipo fuera de servicio."
        >
          <VerificationForm
            onCancel={() => setDialog(null)}
            onSubmit={(v) => send(`/equipment/${id}/verifications`, v, 'Verificación registrada')}
          />
        </DialogContent>
      </Dialog>
      <Dialog open={dialog === 'maintenance'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent wide title="Registrar mantenimiento">
          <MaintenanceForm
            onCancel={() => setDialog(null)}
            onSubmit={(v) => send(`/equipment/${id}/maintenances`, v, 'Mantenimiento registrado')}
          />
        </DialogContent>
      </Dialog>
      {dialog === 'status' && (
        <StatusDialog
          current={e.status}
          onClose={() => setDialog(null)}
          onConfirm={(status, reason) =>
            send(
              `/equipment/${id}/status`,
              { status, reason, version: e.version },
              'Estado actualizado',
            )
          }
        />
      )}
      <ReasonDialog
        open={!!cancelling}
        onOpenChange={(o) => !o && setCancelling(null)}
        title="Anular calibración"
        description={`Certificado ${cancelling?.certificateNumber ?? ''}. El registro se conserva como anulado.`}
        confirmLabel="Anular"
        danger
        onConfirm={async (reason) => {
          const ok = await send(
            `/calibrations/${cancelling!.id}/cancel`,
            { reason, version: cancelling!.version },
            'Calibración anulada',
          );
          if (ok) setCancelling(null);
        }}
      />
    </RequirePermission>
  );
}

function StatusDialog({
  current,
  onClose,
  onConfirm,
}: {
  current: string;
  onClose: () => void;
  onConfirm: (status: string, reason: string) => Promise<unknown>;
}) {
  const [status, setStatus] = React.useState(
    current === 'OPERATIVO' ? 'FUERA_DE_SERVICIO' : 'OPERATIVO',
  );
  const [reason, setReason] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Cambiar estado del equipo">
        <div className="space-y-4">
          <Field label="Nuevo estado" htmlFor="st">
            <NativeSelect id="st" value={status} onChange={(e) => setStatus(e.target.value)}>
              {['OPERATIVO', 'FUERA_DE_SERVICIO', 'DADO_DE_BAJA']
                .filter((s) => s !== current)
                .map((s) => (
                  <option key={s} value={s}>
                    {s === 'OPERATIVO'
                      ? 'Operativo'
                      : s === 'FUERA_DE_SERVICIO'
                        ? 'Fuera de servicio'
                        : 'Dado de baja (definitivo)'}
                  </option>
                ))}
            </NativeSelect>
          </Field>
          <Field label="Motivo" htmlFor="sr" hint="Mínimo 5 caracteres. Queda en la bitácora.">
            <Textarea id="sr" value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          {status === 'DADO_DE_BAJA' && (
            <p className="text-sm text-danger">
              Un equipo dado de baja no puede volver a usarse. Su historial se conserva.
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant={status === 'DADO_DE_BAJA' ? 'danger' : 'default'}
            loading={busy}
            disabled={reason.trim().length < 5}
            onClick={async () => {
              setBusy(true);
              await onConfirm(status, reason.trim()).finally(() => setBusy(false));
            }}
          >
            Confirmar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
