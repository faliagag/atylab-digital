'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { formatCLP, formatDateTime, formatDay } from '@atylab/validation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, NativeSelect } from '@/components/ui/input';
import { useList } from '@/features/common/use-list';
import { useBranches } from '@/features/commercial/pickers';
import { StatusPill, STATUS_LABEL } from '@/features/commercial/status';
import type { WorkOrder } from '@/features/commercial/types';
import { WorkOrderForm } from '@/features/commercial/work-order-form';

const STATUSES = [
  'BORRADOR',
  'PENDIENTE_APROBACION',
  'APROBADA',
  'EN_EJECUCION',
  'EN_REVISION',
  'FINALIZADA',
  'CERRADA',
  'ANULADA',
];

export default function WorkOrdersPage() {
  const { can } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();
  const [status, setStatus] = React.useState('');
  const [branchId, setBranchId] = React.useState('');
  const [creating, setCreating] = React.useState(false);
  const branches = useBranches().data ?? [];
  const list = useList<WorkOrder>('work-orders', '/work-orders', {
    sort: [{ id: 'createdAt', desc: true }],
    filters: { status, branchId },
  });
  const cols: ColumnDef<WorkOrder, unknown>[] = [
    {
      accessorKey: 'folio',
      header: 'Folio',
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.folio}</span>,
    },
    {
      id: 'cliente',
      header: 'Cliente',
      enableSorting: false,
      cell: ({ row }) => <span className="font-medium">{row.original.client.legalName}</span>,
    },
    {
      id: 'obra',
      header: 'Obra',
      enableSorting: false,
      cell: ({ row }) => row.original.project?.name ?? '—',
    },
    {
      id: 'sucursal',
      header: 'Sucursal',
      enableSorting: false,
      cell: ({ row }) => row.original.branch?.name ?? '—',
    },
    {
      id: 'responsable',
      header: 'Responsable',
      enableSorting: false,
      cell: ({ row }) => row.original.responsible?.fullName ?? '—',
    },
    {
      accessorKey: 'plannedStart',
      header: 'Inicio plan.',
      cell: ({ row }) => formatDay(row.original.plannedStart) || '—',
    },
    {
      accessorKey: 'createdAt',
      header: 'Creada',
      cell: ({ row }) => formatDateTime(row.original.createdAt),
    },
    {
      id: 'neto',
      header: 'Neto',
      enableSorting: false,
      cell: ({ row }) => formatCLP(row.original.net),
    },
    {
      accessorKey: 'status',
      header: 'Estado',
      cell: ({ row }) => <StatusPill status={row.original.status} />,
    },
  ];
  return (
    <RequirePermission code="ordenes_trabajo:ver">
      <PageHeader
        title="Órdenes de trabajo"
        description="Servicios aprobados en ejecución. Se generan desde una cotización aprobada o manualmente."
        actions={
          can('ordenes_trabajo:crear') && (
            <Button onClick={() => setCreating(true)}>
              <Plus /> Nueva OT manual
            </Button>
          )
        }
      />
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_220px_200px]">
        <Input
          placeholder="Buscar por folio, cliente o descripción"
          value={list.q}
          onChange={(e) => list.setQ(e.target.value)}
          aria-label="Buscar órdenes"
        />
        <NativeSelect
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Filtrar por estado"
        >
          <option value="">Todos los estados</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL(s)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          value={branchId}
          onChange={(e) => setBranchId(e.target.value)}
          aria-label="Filtrar por sucursal"
        >
          <option value="">Todas las sucursales</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </NativeSelect>
      </div>
      <DataTable
        columns={cols}
        {...list.table}
        onRowClick={(w) => router.push(`/ordenes-trabajo/${w.id}`)}
        emptyTitle="Sin órdenes de trabajo"
        emptyDescription="Las OT se crean al convertir una cotización aprobada o con «Nueva OT manual»."
      />
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent
          wide
          title="Nueva orden de trabajo"
          description="La OT queda en borrador; luego se envía a aprobación."
        >
          <WorkOrderForm
            onCancel={() => setCreating(false)}
            onSubmit={async (body) => {
              try {
                const w = await api<WorkOrder>('/work-orders', { method: 'POST', body });
                toast.success(`OT ${w.folio} creada`);
                setCreating(false);
                await qc.invalidateQueries({ queryKey: ['work-orders'] });
                router.push(`/ordenes-trabajo/${w.id}`);
              } catch (e) {
                toastError(e);
              }
            }}
          />
        </DialogContent>
      </Dialog>
    </RequirePermission>
  );
}
