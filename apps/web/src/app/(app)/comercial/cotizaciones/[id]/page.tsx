'use client';
import * as React from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Ban, CheckCircle2, CopyPlus, Pencil, Send, Wrench, XCircle } from 'lucide-react';
import { formatDateTime, formatDay, formatRut, todayIso } from '@atylab/validation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ReasonDialog } from '@/features/users/reason-dialog';
import { BackLink, Facts } from '@/features/common/detail';
import { LinesTable } from '@/features/commercial/line-editor';
import { useBranches, useInternalUsers } from '@/features/commercial/pickers';
import { QuotationEditor } from '@/features/commercial/quotation-editor';
import { StatusPill } from '@/features/commercial/status';
import type { Quotation, WorkOrder } from '@/features/commercial/types';

type ReasonAction = 'reject' | 'cancel' | 'revise';
const REASON_CFG: Record<
  ReasonAction,
  { title: string; description: string; confirm: string; danger?: boolean; ok: string }
> = {
  reject: {
    title: 'Registrar rechazo del cliente',
    description: 'Indique el motivo informado por el cliente.',
    confirm: 'Registrar rechazo',
    danger: true,
    ok: 'Rechazo registrado',
  },
  cancel: {
    title: 'Anular cotización',
    description: 'La cotización quedará anulada y no podrá reactivarse.',
    confirm: 'Anular',
    danger: true,
    ok: 'Cotización anulada',
  },
  revise: {
    title: 'Crear nueva versión',
    description:
      'Se copiará la versión vigente como borrador editable. Las versiones anteriores se conservan sin cambios.',
    confirm: 'Crear versión',
    ok: 'Nueva versión creada',
  },
};

export default function QuotationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { can } = useAuth();
  const qc = useQueryClient();
  const [editing, setEditing] = React.useState(false);
  const [reason, setReason] = React.useState<ReasonAction | null>(null);
  const [approving, setApproving] = React.useState(false);
  const [converting, setConverting] = React.useState(false);
  const { data: q } = useQuery({
    queryKey: ['quotations', id],
    queryFn: () => api<Quotation>(`/quotations/${id}`),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['quotations'] });

  async function post(path: string, body: object, ok: string) {
    try {
      await api(`/quotations/${id}/${path}`, {
        method: 'POST',
        body: { ...body, version: q!.version },
      });
      toast.success(ok);
      await refresh();
      return true;
    } catch (e) {
      toastError(e);
      throw e;
    }
  }

  if (!q) return <Skeleton className="h-64" />;
  const s = q.status;
  const expired = q.validUntil.slice(0, 10) < todayIso();
  return (
    <RequirePermission code="comercial:ver">
      <BackLink href="/comercial">Comercial</BackLink>
      <PageHeader
        title={`Cotización ${q.folio}`}
        description={`${q.client.legalName}${q.client.rut ? ` · RUT ${formatRut(q.client.rut)}` : ''}`}
        actions={
          !editing && (
            <>
              {s === 'BORRADOR' && can('comercial:editar') && (
                <>
                  <Button variant="outline" onClick={() => setEditing(true)}>
                    <Pencil /> Editar
                  </Button>
                  <Button
                    onClick={() =>
                      post('send', {}, 'Cotización marcada como enviada').catch(() => undefined)
                    }
                  >
                    <Send /> Marcar como enviada
                  </Button>
                </>
              )}
              {s === 'ENVIADA' && can('comercial:aprobar') && (
                <>
                  <Button variant="outline" onClick={() => setReason('reject')}>
                    <XCircle /> Rechazo
                  </Button>
                  <Button
                    onClick={() => setApproving(true)}
                    disabled={expired}
                    title={expired ? 'Vencida: cree una nueva versión' : undefined}
                  >
                    <CheckCircle2 /> Aceptación
                  </Button>
                </>
              )}
              {(s === 'ENVIADA' || s === 'RECHAZADA') && can('comercial:editar') && (
                <Button variant="outline" onClick={() => setReason('revise')}>
                  <CopyPlus /> Nueva versión
                </Button>
              )}
              {s === 'APROBADA' && can('ordenes_trabajo:crear') && (
                <Button onClick={() => setConverting(true)}>
                  <Wrench /> Convertir en OT
                </Button>
              )}
              {['BORRADOR', 'ENVIADA', 'APROBADA', 'RECHAZADA'].includes(s) &&
                can('comercial:anular') && (
                  <Button variant="ghost" onClick={() => setReason('cancel')}>
                    <Ban /> Anular
                  </Button>
                )}
            </>
          )
        }
      />
      {editing ? (
        <QuotationEditor
          initial={q}
          onCancel={() => setEditing(false)}
          onSubmit={async (body) => {
            try {
              await api(`/quotations/${id}`, {
                method: 'PATCH',
                body: { ...body, version: q.version },
              });
              toast.success('Borrador guardado');
              setEditing(false);
              await refresh();
            } catch (e) {
              toastError(e);
            }
          }}
        />
      ) : (
        <div className="grid gap-4">
          <Card>
            <CardContent className="pt-5">
              <Facts
                items={[
                  ['Estado', <StatusPill key="s" status={s} />],
                  [
                    'Cliente',
                    <Link
                      key="c"
                      className="text-secondary hover:underline"
                      href={`/clientes/${q.client.id}`}
                    >
                      {q.client.legalName}
                    </Link>,
                  ],
                  [
                    'Obra',
                    q.project ? (
                      <Link
                        key="p"
                        className="text-secondary hover:underline"
                        href={`/obras/${q.project.id}`}
                      >
                        {q.project.code} · {q.project.name}
                      </Link>
                    ) : null,
                  ],
                  [
                    'Contacto',
                    q.contact
                      ? `${q.contact.fullName}${q.contact.email ? ` (${q.contact.email})` : ''}`
                      : null,
                  ],
                  [
                    'Válida hasta',
                    <span
                      key="v"
                      className={
                        expired && ['BORRADOR', 'ENVIADA'].includes(s) ? 'text-danger' : ''
                      }
                    >
                      {formatDay(q.validUntil)}
                      {expired && ['BORRADOR', 'ENVIADA'].includes(s) ? ' (vencida)' : ''}
                    </span>,
                  ],
                  [
                    'Creada',
                    `${formatDateTime(q.createdAt)}${q.createdBy ? ` por ${q.createdBy.fullName}` : ''}`,
                  ],
                  ['Enviada', q.sentAt ? formatDateTime(q.sentAt) : null],
                  [
                    'Decisión',
                    q.decidedAt
                      ? `${formatDateTime(q.decidedAt)}${q.decisionNote ? ` · ${q.decisionNote}` : ''}`
                      : null,
                  ],
                  [
                    'Orden de trabajo',
                    q.workOrder ? (
                      <Link
                        key="w"
                        className="text-secondary hover:underline"
                        href={`/ordenes-trabajo/${q.workOrder.id}`}
                      >
                        {q.workOrder.folio}
                      </Link>
                    ) : null,
                  ],
                ]}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Versiones</CardTitle>
            </CardHeader>
            <CardContent>
              <Tabs defaultValue={String(q.currentVersion)}>
                <TabsList className="mb-3">
                  {q.versions?.map((v) => (
                    <TabsTrigger key={v.id} value={String(v.number)}>
                      v{v.number}{' '}
                      {v.number === q.currentVersion && (
                        <Badge tone="primary" className="ml-1">
                          vigente
                        </Badge>
                      )}
                    </TabsTrigger>
                  ))}
                </TabsList>
                {q.versions?.map((v) => (
                  <TabsContent key={v.id} value={String(v.number)} className="space-y-3">
                    <p className="text-xs text-muted">
                      Creada el {formatDateTime(v.createdAt)}
                      {v.changeReason ? ` · Motivo: ${v.changeReason}` : ''}
                    </p>
                    <LinesTable
                      items={v.items}
                      totals={[
                        { label: 'Subtotal', value: v.subtotal },
                        { label: 'Descuentos', value: v.discountTotal, negative: true },
                        { label: 'Neto', value: v.net },
                        {
                          label: Number(v.taxRate) === 0 ? 'IVA (exento)' : 'IVA 19 %',
                          value: v.tax,
                        },
                        { label: 'Total', value: v.total, strong: true },
                      ]}
                    />
                    {v.conditions && (
                      <div className="text-sm">
                        <p className="text-xs text-muted">Condiciones comerciales</p>
                        <p className="whitespace-pre-line">{v.conditions}</p>
                      </div>
                    )}
                    {v.notes && (
                      <div className="text-sm">
                        <p className="text-xs text-muted">Notas internas</p>
                        <p className="whitespace-pre-line">{v.notes}</p>
                      </div>
                    )}
                  </TabsContent>
                ))}
              </Tabs>
              <p className="mt-4 text-xs text-muted">
                La generación del PDF y el envío por correo al cliente se incorporan en la Fase 5
                (documentos e informes).
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {reason && (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setReason(null)}
          title={REASON_CFG[reason].title}
          description={REASON_CFG[reason].description}
          confirmLabel={REASON_CFG[reason].confirm}
          danger={REASON_CFG[reason].danger}
          onConfirm={async (r) => {
            await post(reason, { reason: r }, REASON_CFG[reason].ok);
          }}
        />
      )}
      <ApproveDialog
        open={approving}
        onOpenChange={setApproving}
        onConfirm={(note) => post('approve', { note: note || undefined }, 'Aceptación registrada')}
      />
      <ConvertDialog
        open={converting}
        onOpenChange={setConverting}
        onConfirm={async (body) => {
          try {
            const r = await api<{ workOrder: WorkOrder }>(`/quotations/${id}/convert`, {
              method: 'POST',
              body: { ...body, version: q.version },
            });
            toast.success(`Orden de trabajo ${r.workOrder.folio} creada`);
            await qc.invalidateQueries({ queryKey: ['work-orders'] });
            router.push(`/ordenes-trabajo/${r.workOrder.id}`);
          } catch (e) {
            toastError(e);
          }
        }}
      />
    </RequirePermission>
  );
}

function ApproveDialog({
  open,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onConfirm: (note: string) => Promise<unknown>;
}) {
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Registrar aceptación del cliente"
        description="Registre la referencia de la aceptación (orden de compra, correo, etc.)."
      >
        <Field label="Referencia o nota (opcional)" htmlFor="ap-note">
          <Textarea
            id="ap-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={1000}
          />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm(note.trim());
                onOpenChange(false);
              } catch {
                /* el error ya se mostró */
              } finally {
                setBusy(false);
              }
            }}
          >
            Registrar aceptación
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ConvertDialog({
  open,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onConfirm: (b: Record<string, string | undefined>) => Promise<void>;
}) {
  const branches = (useBranches().data ?? []).filter((b) => b.active);
  const users = useInternalUsers().data ?? [];
  const [v, setV] = React.useState({
    branchId: '',
    responsibleId: '',
    plannedStart: '',
    plannedEnd: '',
  });
  const [busy, setBusy] = React.useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setV({ ...v, [k]: e.target.value });
  const invalid = !!v.plannedStart && !!v.plannedEnd && v.plannedEnd < v.plannedStart;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Convertir en orden de trabajo"
        description="Se creará una OT con los ítems de la versión vigente, pendiente de aprobación."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Sucursal" htmlFor="cv-branch">
            <NativeSelect id="cv-branch" value={v.branchId} onChange={set('branchId')}>
              <option value="">Sin asignar</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {users.length > 0 && (
            <Field label="Responsable" htmlFor="cv-resp">
              <NativeSelect id="cv-resp" value={v.responsibleId} onChange={set('responsibleId')}>
                <option value="">Sin asignar</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          )}
          <Field label="Inicio planificado" htmlFor="cv-start">
            <Input
              id="cv-start"
              type="date"
              value={v.plannedStart}
              onChange={set('plannedStart')}
            />
          </Field>
          <Field
            label="Término planificado"
            htmlFor="cv-end"
            error={invalid ? 'Debe ser posterior al inicio' : undefined}
          >
            <Input id="cv-end" type="date" value={v.plannedEnd} onChange={set('plannedEnd')} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            disabled={invalid}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              await onConfirm(
                Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x || undefined])),
              );
              setBusy(false);
            }}
          >
            Crear OT
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
