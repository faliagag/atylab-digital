'use client';
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { CheckCircle2, Eye, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { formatDateTime, formatDay } from '@atylab/validation';
import { api, type Paginated } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { Facts } from '@/features/common/detail';
import { useList } from '@/features/common/use-list';
import { StatusPill } from '@/features/commercial/status';
import { ReasonDialog } from '@/features/users/reason-dialog';
import { LongText } from '@/features/quality/common';
import type { ServiceRequest } from '@/features/portal/types';

export default function ServiceRequestsPage() {
  const [status, setStatus] = React.useState('');
  const [openId, setOpenId] = React.useState<string | null>(null);
  const list = useList<ServiceRequest>('requests', '/service-requests', { filters: { status } });
  const columns: ColumnDef<ServiceRequest, unknown>[] = [
    {
      accessorKey: 'code',
      header: 'Solicitud',
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.code}</span>,
    },
    {
      id: 'cliente',
      header: 'Cliente',
      enableSorting: false,
      cell: ({ row }) => (
        <div>
          <div className="font-medium">{row.original.client.legalName}</div>
          <div className="text-xs text-muted">{row.original.createdBy.fullName}</div>
        </div>
      ),
    },
    {
      id: 'servicio',
      header: 'Servicio',
      enableSorting: false,
      cell: ({ row }) => (
        <div>
          <div>{row.original.title}</div>
          <div className="text-xs text-muted">{row.original.project?.name}</div>
        </div>
      ),
    },
    {
      accessorKey: 'createdAt',
      header: 'Ingresada',
      cell: ({ row }) => formatDay(row.original.createdAt),
    },
    {
      accessorKey: 'desiredDate',
      header: 'Fecha deseada',
      cell: ({ row }) => formatDay(row.original.desiredDate) || '—',
    },
    {
      accessorKey: 'status',
      header: 'Estado',
      cell: ({ row }) => <StatusPill status={row.original.status} />,
    },
  ];
  return (
    <RequirePermission code="solicitudes:ver">
      <PageHeader
        title="Solicitudes de servicio"
        description="Solicitudes ingresadas por los clientes desde el portal."
      />
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_220px]">
        <Input
          placeholder="Buscar por folio, servicio o cliente"
          value={list.q}
          onChange={(e) => list.setQ(e.target.value)}
          aria-label="Buscar solicitudes"
        />
        <NativeSelect
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Estado"
        >
          <option value="">Todos los estados</option>
          <option value="RECIBIDA">Recibida</option>
          <option value="EN_REVISION">En revisión</option>
          <option value="ACEPTADA">Aceptada</option>
          <option value="RECHAZADA">Rechazada</option>
          <option value="ANULADA">Retirada por el cliente</option>
        </NativeSelect>
      </div>
      <DataTable
        columns={columns}
        {...list.table}
        onRowClick={(r) => setOpenId(r.id)}
        emptyTitle="Sin solicitudes"
        emptyDescription="Los clientes ingresan solicitudes desde el portal de clientes."
      />
      {openId && <RequestDialog id={openId} onClose={() => setOpenId(null)} />}
    </RequirePermission>
  );
}

function RequestDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [rejecting, setRejecting] = React.useState(false);
  const [note, setNote] = React.useState('');
  const [quotationId, setQuotation] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const { data: r } = useQuery({
    queryKey: ['requests', id],
    queryFn: () => api<ServiceRequest>(`/service-requests/${id}`),
  });
  const quotes = useQuery({
    queryKey: ['requests', 'quotes', r?.client.id],
    queryFn: () =>
      api<Paginated<{ id: string; folio: string; status: string }>>('/quotations', {
        query: { clientId: r!.client.id, pageSize: 50 },
      }),
    enabled: !!r && can('comercial:ver'),
    select: (x) => x.data.filter((q) => q.status !== 'ANULADA'),
  }).data;
  const refresh = () => qc.invalidateQueries({ predicate: (x) => x.queryKey[0] === 'requests' });
  async function act(path: string, body: object, ok: string) {
    setBusy(true);
    try {
      await api(`/service-requests/${id}/${path}`, { method: 'POST', body });
      toast.success(ok);
      await refresh();
      return true;
    } catch (e) {
      toastError(e);
      return false;
    } finally {
      setBusy(false);
    }
  }
  const pending = r && ['RECIBIDA', 'EN_REVISION'].includes(r.status);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide title={r ? `Solicitud ${r.code}` : 'Solicitud'} description={r?.title}>
        {!r ? (
          <Skeleton className="h-48" />
        ) : (
          <div className="grid gap-4">
            <Facts
              items={[
                ['Estado', <StatusPill key="s" status={r.status} />],
                ['Cliente', `${r.client.legalName} (${r.client.rut})`],
                ['Solicitante', `${r.createdBy.fullName} · ${r.createdBy.email}`],
                ['Teléfono', r.contactPhone],
                ['Ingresada', formatDateTime(r.createdAt)],
                ['Obra', r.project && `${r.project.code} · ${r.project.name}`],
                ['Dirección', r.siteAddress],
                ['Muestras estimadas', r.sampleEstimate],
                ['Fecha deseada', formatDay(r.desiredDate)],
                ['Revisó', r.reviewedBy?.fullName],
                ['Cotización', r.quotation?.folio],
              ]}
            />
            <LongText label="Detalle" value={r.description} />
            {r.responseNote && <LongText label="Respuesta" value={r.responseNote} />}
            {r.cancelReason && (
              <LongText label="Motivo de retiro del cliente" value={r.cancelReason} />
            )}
            {pending && can('solicitudes:aprobar', 'global') && (
              <div className="grid gap-4 rounded-md border border-border p-4 sm:grid-cols-2">
                <Field
                  label="Cotización emitida (opcional)"
                  htmlFor="sr-q"
                  hint="Cree la cotización en Comercial y vincúlela aquí"
                >
                  <NativeSelect
                    id="sr-q"
                    value={quotationId}
                    onChange={(e) => setQuotation(e.target.value)}
                  >
                    <option value="">Sin cotización</option>
                    {quotes?.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.folio}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
                <Field label="Respuesta al cliente" htmlFor="sr-note">
                  <Textarea id="sr-note" value={note} onChange={(e) => setNote(e.target.value)} />
                </Field>
              </div>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cerrar
          </Button>
          {r?.status === 'RECIBIDA' && can('solicitudes:editar', 'global') && (
            <Button
              variant="outline"
              loading={busy}
              onClick={() => act('review', { version: r.version }, 'Solicitud en revisión')}
            >
              <Eye /> Tomar para revisión
            </Button>
          )}
          {pending && can('solicitudes:aprobar', 'global') && (
            <>
              <Button variant="outline" onClick={() => setRejecting(true)}>
                <XCircle /> Rechazar
              </Button>
              <Button
                loading={busy}
                onClick={async () => {
                  if (
                    await act(
                      'accept',
                      { version: r!.version, note: note || null, quotationId: quotationId || null },
                      'Solicitud aceptada',
                    )
                  )
                    onClose();
                }}
              >
                <CheckCircle2 /> Aceptar
              </Button>
            </>
          )}
        </DialogFooter>
        <ReasonDialog
          open={rejecting}
          onOpenChange={setRejecting}
          title="Rechazar solicitud"
          description="El motivo se muestra al cliente en el portal."
          confirmLabel="Rechazar"
          danger
          onConfirm={async (reason) => {
            if (await act('reject', { version: r!.version, reason }, 'Solicitud rechazada')) {
              setRejecting(false);
              onClose();
            }
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
