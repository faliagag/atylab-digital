'use client';
import * as React from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Pencil, Receipt } from 'lucide-react';
import { formatCLP, formatDateTime, formatDay } from '@atylab/validation';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, NativeSelect, Textarea } from '@/components/ui/input';
import { Checkbox, Skeleton } from '@/components/ui/misc';
import { BackLink, Facts, MiniTable } from '@/features/common/detail';
import { LinesTable } from '@/features/commercial/line-editor';
import { StatusPill, STATUS_LABEL } from '@/features/commercial/status';
import type { Invoice, WorkOrder } from '@/features/commercial/types';
import { WorkOrderForm } from '@/features/commercial/work-order-form';

/** Etiqueta del botón para cada transición, según el estado de origen. */
function transitionLabel(from: string, to: string) {
  if (to === 'ANULADA') return 'Anular';
  if (from === 'PENDIENTE_APROBACION' && to === 'BORRADOR') return 'Devolver a borrador';
  if (from === 'EN_REVISION' && to === 'EN_EJECUCION') return 'Devolver a ejecución';
  return (
    (
      {
        PENDIENTE_APROBACION: 'Enviar a aprobación',
        APROBADA: 'Aprobar',
        EN_EJECUCION: 'Iniciar ejecución',
        EN_REVISION: 'Enviar a revisión',
        FINALIZADA: 'Finalizar',
        CERRADA: 'Cerrar OT',
      } as Record<string, string>
    )[to] ?? STATUS_LABEL(to)
  );
}
const NEEDS_REASON = (from: string, to: string) =>
  to === 'ANULADA' ||
  (from === 'PENDIENTE_APROBACION' && to === 'BORRADOR') ||
  (from === 'EN_REVISION' && to === 'EN_EJECUCION');
const BILLABLE = ['APROBADA', 'EN_EJECUCION', 'EN_REVISION', 'FINALIZADA', 'CERRADA'];

export default function WorkOrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { can } = useAuth();
  const qc = useQueryClient();
  const [editing, setEditing] = React.useState(false);
  const [target, setTarget] = React.useState<string | null>(null);
  const { data: w } = useQuery({
    queryKey: ['work-orders', id],
    queryFn: () => api<WorkOrder>(`/work-orders/${id}`),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['work-orders'] });
  const itemsEditable =
    w &&
    ['APROBADA', 'EN_EJECUCION', 'EN_REVISION'].includes(w.status) &&
    can('ordenes_trabajo:editar');

  async function setItem(itemId: string, status: string) {
    try {
      await api(`/work-orders/${id}/items/${itemId}`, {
        method: 'PATCH',
        body: { status, version: w!.version },
      });
      await refresh();
    } catch (e) {
      toastError(e);
    }
  }
  async function createInvoice() {
    try {
      const inv = await api<Invoice>('/finance/invoices', {
        method: 'POST',
        body: { clientId: w!.client.id, workOrderId: id },
      });
      toast.success(`Documento de cobro ${inv.folio} creado en borrador`);
      router.push(`/finanzas/documentos/${inv.id}`);
    } catch (e) {
      toastError(e);
    }
  }

  if (!w) return <Skeleton className="h-64" />;
  return (
    <RequirePermission code="ordenes_trabajo:ver">
      <BackLink href="/ordenes-trabajo">Órdenes de trabajo</BackLink>
      <PageHeader
        title={`OT ${w.folio}`}
        description={w.client.legalName}
        actions={
          !editing && (
            <>
              {w.status === 'BORRADOR' && can('ordenes_trabajo:editar') && (
                <Button variant="outline" onClick={() => setEditing(true)}>
                  <Pencil /> Editar
                </Button>
              )}
              {BILLABLE.includes(w.status) && can('finanzas:crear', 'global') && (
                <Button variant="outline" onClick={createInvoice}>
                  <Receipt /> Documento de cobro
                </Button>
              )}
              {w.allowedTransitions?.map((to) => (
                <Button
                  key={to}
                  variant={
                    to === 'ANULADA' ? 'ghost' : NEEDS_REASON(w.status, to) ? 'outline' : 'default'
                  }
                  onClick={() => setTarget(to)}
                >
                  {transitionLabel(w.status, to)}
                </Button>
              ))}
            </>
          )
        }
      />
      {editing ? (
        <Card>
          <CardContent className="pt-5">
            <WorkOrderForm
              initial={w}
              onCancel={() => setEditing(false)}
              onSubmit={async (body) => {
                try {
                  await api(`/work-orders/${id}`, {
                    method: 'PATCH',
                    body: { ...body, version: w.version },
                  });
                  toast.success('OT actualizada');
                  setEditing(false);
                  await refresh();
                } catch (e) {
                  toastError(e);
                }
              }}
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          <Card>
            <CardContent className="pt-5">
              <Facts
                items={[
                  ['Estado', <StatusPill key="s" status={w.status} />],
                  [
                    'Cliente',
                    <Link
                      key="c"
                      className="text-secondary hover:underline"
                      href={`/clientes/${w.client.id}`}
                    >
                      {w.client.legalName}
                    </Link>,
                  ],
                  [
                    'Obra',
                    w.project ? (
                      <Link
                        key="p"
                        className="text-secondary hover:underline"
                        href={`/obras/${w.project.id}`}
                      >
                        {w.project.code} · {w.project.name}
                      </Link>
                    ) : null,
                  ],
                  [
                    'Cotización',
                    w.quotation ? (
                      <Link
                        key="q"
                        className="text-secondary hover:underline"
                        href={`/comercial/cotizaciones/${w.quotation.id}`}
                      >
                        {w.quotation.folio} (v{w.quotation.currentVersion})
                      </Link>
                    ) : (
                      'OT manual'
                    ),
                  ],
                  ['Sucursal', w.branch?.name],
                  ['Responsable', w.responsible?.fullName],
                  [
                    'Planificación',
                    [formatDay(w.plannedStart), formatDay(w.plannedEnd)]
                      .filter(Boolean)
                      .join(' al '),
                  ],
                  ['Inicio real', w.startedAt ? formatDateTime(w.startedAt) : null],
                  ['Finalización', w.finishedAt ? formatDateTime(w.finishedAt) : null],
                  ['Cierre', w.closedAt ? formatDateTime(w.closedAt) : null],
                  ['Excepción de cierre', w.closeExceptionReason],
                  ['Descripción', w.description],
                ]}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Ítems</CardTitle>
            </CardHeader>
            <CardContent>
              <LinesTable
                showDiscount={false}
                items={w.items ?? []}
                totals={[{ label: 'Neto', value: w.net, strong: true }]}
                extra={(i) => {
                  const it = w.items![i];
                  return itemsEditable ? (
                    <NativeSelect
                      className="h-8 w-36"
                      aria-label={`Estado ítem ${it.position}`}
                      value={it.status}
                      onChange={(e) => setItem(it.id!, e.target.value)}
                    >
                      {[
                        'PENDIENTE',
                        'EN_PROCESO',
                        'COMPLETADO',
                        ...(can('ordenes_trabajo:anular') ? ['ANULADO'] : []),
                      ].map((s) => (
                        <option key={s} value={s}>
                          {STATUS_LABEL(s)}
                        </option>
                      ))}
                    </NativeSelect>
                  ) : (
                    <StatusPill status={it.status ?? 'PENDIENTE'} />
                  );
                }}
              />
            </CardContent>
          </Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Historial de estados</CardTitle>
              </CardHeader>
              <CardContent>
                <MiniTable
                  rows={[...(w.history ?? [])].reverse()}
                  empty="Sin cambios."
                  cols={[
                    ['Fecha', (h) => formatDateTime(h.changedAt)],
                    [
                      'Cambio',
                      (h) =>
                        `${h.fromStatus ? STATUS_LABEL(h.fromStatus) + ' → ' : ''}${STATUS_LABEL(h.toStatus)}`,
                    ],
                    ['Motivo', (h) => h.reason ?? '—'],
                  ]}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Documentos de cobro</CardTitle>
              </CardHeader>
              <CardContent>
                <MiniTable
                  rows={w.invoices ?? []}
                  empty="Sin documentos de cobro."
                  rowHref={
                    can('finanzas:ver', 'global')
                      ? (r) => `/finanzas/documentos/${r.id}`
                      : undefined
                  }
                  cols={[
                    ['Folio', (r) => r.folio],
                    ['Estado', (r) => <StatusPill status={r.status} />],
                    ['Total', (r) => formatCLP(r.total), 'text-right'],
                  ]}
                />
              </CardContent>
            </Card>
          </div>
        </div>
      )}
      {target && (
        <TransitionDialog
          from={w.status}
          to={target}
          canException={can('ordenes_trabajo:aprobar', 'global')}
          onClose={() => setTarget(null)}
          onConfirm={async (reason, closeException) => {
            await api(`/work-orders/${id}/transition`, {
              method: 'POST',
              body: {
                to: target,
                version: w.version,
                reason: reason || undefined,
                closeException: closeException || undefined,
              },
            });
            toast.success(`OT ${STATUS_LABEL(target).toLowerCase()}`);
            await refresh();
          }}
        />
      )}
    </RequirePermission>
  );
}

function TransitionDialog({
  from,
  to,
  canException,
  onClose,
  onConfirm,
}: {
  from: string;
  to: string;
  canException: boolean;
  onClose: () => void;
  onConfirm: (reason: string, closeException: boolean) => Promise<void>;
}) {
  const [reason, setReason] = React.useState('');
  const [exception, setException] = React.useState(false);
  const [pendingMsg, setPendingMsg] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const needsReason = NEEDS_REASON(from, to) || exception;
  const valid = !needsReason || reason.trim().length >= 5;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={transitionLabel(from, to)}
        description={`${STATUS_LABEL(from)} → ${STATUS_LABEL(to)}. El cambio queda en el historial y en la bitácora.`}
      >
        {pendingMsg && (
          <div
            role="alert"
            className="mb-3 rounded-md border border-warning/40 bg-amber-50 p-3 text-sm"
          >
            {pendingMsg}
            {canException ? (
              <label className="mt-2 flex items-center gap-2">
                <Checkbox
                  checked={exception}
                  onCheckedChange={(v) => setException(v === true)}
                  aria-label="Cerrar con excepción"
                />{' '}
                Cerrar con excepción autorizada
              </label>
            ) : (
              <p className="mt-1 text-xs">
                Sólo un perfil con aprobación global puede autorizar la excepción.
              </p>
            )}
          </div>
        )}
        <Field
          label={needsReason ? 'Motivo' : 'Comentario (opcional)'}
          htmlFor="tr-reason"
          hint={needsReason ? 'Obligatorio, mínimo 5 caracteres.' : undefined}
        >
          <Textarea
            id="tr-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={1000}
          />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant={to === 'ANULADA' ? 'danger' : 'default'}
            disabled={!valid}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm(reason.trim(), exception);
                onClose();
              } catch (e) {
                if (e instanceof ApiError && e.code === 'ITEMS_PENDIENTES')
                  setPendingMsg(e.message);
                else toastError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            Confirmar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
