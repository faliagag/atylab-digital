'use client';
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { formatDateTime, formatDay } from '@atylab/validation';
import { api } from '@/lib/api';
import { toastError } from '@/lib/errors';
import { PageHeader } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Facts } from '@/features/common/detail';
import { useList } from '@/features/common/use-list';
import { StatusPill } from '@/features/commercial/status';
import { ReasonDialog } from '@/features/users/reason-dialog';
import { LongText, useForm } from '@/features/quality/common';
import type { ServiceRequest } from '@/features/portal/types';

export default function PortalRequests() {
  const [creating, setCreating] = React.useState(false);
  const [open, setOpen] = React.useState<ServiceRequest | null>(null);
  const list = useList<ServiceRequest>('portal-requests', '/portal/requests');
  const columns: ColumnDef<ServiceRequest, unknown>[] = [
    {
      id: 'code',
      header: 'Solicitud',
      enableSorting: false,
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.code}</span>,
    },
    {
      id: 'title',
      header: 'Servicio',
      enableSorting: false,
      cell: ({ row }) => (
        <div>
          <div className="font-medium">{row.original.title}</div>
          <div className="text-xs text-muted">{row.original.project?.name}</div>
        </div>
      ),
    },
    {
      id: 'fecha',
      header: 'Ingresada',
      enableSorting: false,
      cell: ({ row }) => formatDay(row.original.createdAt),
    },
    {
      id: 'deseada',
      header: 'Fecha deseada',
      enableSorting: false,
      cell: ({ row }) => formatDay(row.original.desiredDate) || '—',
    },
    {
      id: 'estado',
      header: 'Estado',
      enableSorting: false,
      cell: ({ row }) => <StatusPill status={row.original.status} />,
    },
  ];
  return (
    <>
      <PageHeader
        title="Solicitudes de servicio"
        description="Pida ensayos o servicios al laboratorio y siga su respuesta."
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus /> Nueva solicitud
          </Button>
        }
      />
      <DataTable
        columns={columns}
        {...list.table}
        onRowClick={setOpen}
        emptyTitle="Sin solicitudes"
        emptyDescription="Ingrese una solicitud y el laboratorio le responderá con una cotización."
      />
      {creating && <NewRequest onClose={() => setCreating(false)} />}
      {open && <RequestDialog r={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function NewRequest({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const projects = useQuery({
    queryKey: ['portal', 'projects'],
    queryFn: () => api<{ id: string; code: string; name: string }[]>('/portal/projects'),
  }).data;
  const { v, set } = useForm({
    projectId: '',
    title: '',
    description: '',
    sampleEstimate: '',
    desiredDate: '',
    siteAddress: '',
    contactPhone: '',
  });
  const [busy, setBusy] = React.useState(false);
  const valid = v.title.trim().length >= 5 && v.description.trim().length >= 10;
  async function submit() {
    setBusy(true);
    try {
      const r = await api<ServiceRequest>('/portal/requests', {
        method: 'POST',
        body: {
          ...v,
          projectId: v.projectId || null,
          sampleEstimate: v.sampleEstimate ? Number(v.sampleEstimate) : null,
          desiredDate: v.desiredDate || null,
        },
      });
      toast.success(`Solicitud ${r.code} enviada`);
      await qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith('portal') });
      onClose();
    } catch (e) {
      toastError(e);
    }
    setBusy(false);
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide title="Nueva solicitud de servicio">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field
              label="Servicio solicitado"
              htmlFor="r-title"
              hint="Ej.: Ensayos de compresión de hormigón"
            >
              <Input id="r-title" value={v.title} onChange={set('title')} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field
              label="Detalle"
              htmlFor="r-desc"
              hint="Ensayos, materiales, normas técnicas y cualquier requisito especial"
            >
              <Textarea id="r-desc" value={v.description} onChange={set('description')} />
            </Field>
          </div>
          <Field label="Obra" htmlFor="r-proj">
            <NativeSelect id="r-proj" value={v.projectId} onChange={set('projectId')}>
              <option value="">Sin obra registrada</option>
              {projects?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {p.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Cantidad estimada de muestras" htmlFor="r-n">
            <Input
              id="r-n"
              type="number"
              min={1}
              value={v.sampleEstimate}
              onChange={set('sampleEstimate')}
            />
          </Field>
          <Field label="Fecha deseada" htmlFor="r-date">
            <Input id="r-date" type="date" value={v.desiredDate} onChange={set('desiredDate')} />
          </Field>
          <Field label="Teléfono de contacto" htmlFor="r-phone">
            <Input id="r-phone" value={v.contactPhone} onChange={set('contactPhone')} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Dirección de la obra o de retiro" htmlFor="r-addr">
              <Input id="r-addr" value={v.siteAddress} onChange={set('siteAddress')} />
            </Field>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button loading={busy} disabled={!valid} onClick={submit}>
            Enviar solicitud
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RequestDialog({ r, onClose }: { r: ServiceRequest; onClose: () => void }) {
  const qc = useQueryClient();
  const [cancelling, setCancelling] = React.useState(false);
  const pending = ['RECIBIDA', 'EN_REVISION'].includes(r.status);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide title={`Solicitud ${r.code}`} description={r.title}>
        <div className="grid gap-4">
          <Facts
            items={[
              ['Estado', <StatusPill key="s" status={r.status} />],
              ['Ingresada', `${formatDateTime(r.createdAt)} por ${r.createdBy.fullName}`],
              ['Obra', r.project?.name],
              ['Muestras estimadas', r.sampleEstimate],
              ['Fecha deseada', formatDay(r.desiredDate)],
              ['Cotización', r.quotation?.folio],
              ['Respuesta', r.reviewedAt && formatDateTime(r.reviewedAt)],
            ]}
          />
          <LongText label="Detalle" value={r.description} />
          {r.responseNote && <LongText label="Respuesta del laboratorio" value={r.responseNote} />}
          {r.cancelReason && <LongText label="Motivo de retiro" value={r.cancelReason} />}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cerrar
          </Button>
          {pending && (
            <Button variant="danger" onClick={() => setCancelling(true)}>
              Retirar solicitud
            </Button>
          )}
        </DialogFooter>
        <ReasonDialog
          open={cancelling}
          onOpenChange={setCancelling}
          title="Retirar solicitud"
          description="El laboratorio verá el motivo."
          confirmLabel="Retirar"
          danger
          onConfirm={async (reason) => {
            try {
              await api(`/portal/requests/${r.id}/cancel`, {
                method: 'POST',
                body: { version: r.version, reason },
              });
              toast.success('Solicitud retirada');
              await qc.invalidateQueries({
                predicate: (x) => String(x.queryKey[0]).startsWith('portal'),
              });
              onClose();
            } catch (e) {
              toastError(e);
            }
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
