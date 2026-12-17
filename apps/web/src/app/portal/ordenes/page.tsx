'use client';
import { useRouter } from 'next/navigation';
import type { ColumnDef } from '@tanstack/react-table';
import { formatDay } from '@atylab/validation';
import { PageHeader } from '@/components/layout/app-shell';
import { DataTable } from '@/components/ui/data-table';
import { Input } from '@/components/ui/input';
import { useList } from '@/features/common/use-list';
import { StatusPill } from '@/features/commercial/status';
import type { PortalWorkOrder } from '@/features/portal/types';

export default function PortalOrders() {
  const router = useRouter();
  const list = useList<PortalWorkOrder>('portal-orders', '/portal/work-orders');
  const columns: ColumnDef<PortalWorkOrder, unknown>[] = [
    {
      id: 'folio',
      header: 'Orden',
      enableSorting: false,
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.folio}</span>,
    },
    {
      id: 'obra',
      header: 'Obra / descripción',
      enableSorting: false,
      cell: ({ row }) => (
        <div>
          <div className="font-medium">{row.original.project?.name ?? '—'}</div>
          {row.original.description && (
            <div className="text-xs text-muted">{row.original.description}</div>
          )}
        </div>
      ),
    },
    {
      id: 'muestras',
      header: 'Muestras',
      enableSorting: false,
      cell: ({ row }) => row.original._count.samples,
    },
    {
      id: 'fecha',
      header: 'Creada',
      enableSorting: false,
      cell: ({ row }) => formatDay(row.original.createdAt),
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
        title="Órdenes de trabajo"
        description="Avance de sus servicios en el laboratorio."
      />
      <Input
        className="mb-4 max-w-sm"
        placeholder="Buscar por folio"
        value={list.q}
        onChange={(e) => list.setQ(e.target.value)}
        aria-label="Buscar órdenes"
      />
      <DataTable
        columns={columns}
        {...list.table}
        onRowClick={(w) => router.push(`/portal/ordenes/${w.id}`)}
        emptyTitle="Sin órdenes de trabajo"
        emptyDescription="Las órdenes aparecen cuando el laboratorio las aprueba."
      />
    </>
  );
}
