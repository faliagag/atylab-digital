'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { PackagePlus } from 'lucide-react';
import { toast } from 'sonner';
import { formatDateTime } from '@atylab/validation';
import { useAuth } from '@/lib/auth';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Input, NativeSelect } from '@/components/ui/input';
import { useList } from '@/features/common/use-list';
import { StatusPill, STATUS_LABEL } from '@/features/commercial/status';
import { ReceiveDialog } from '@/features/lab/receive-dialog';
import type { Sample } from '@/features/lab/types';

export default function SamplesPage() {
  const { can } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();
  const [status, setStatus] = React.useState('');
  const [receiving, setReceiving] = React.useState(false);
  const list = useList<Sample>('samples', '/samples', {
    sort: [{ id: 'receivedAt', desc: true }],
    filters: { status },
  });
  const cols: ColumnDef<Sample, unknown>[] = [
    {
      accessorKey: 'code',
      header: 'Código',
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.code}</span>,
    },
    {
      id: 'desc',
      header: 'Muestra',
      enableSorting: false,
      cell: ({ row }) => (
        <div>
          <div className="font-medium">{row.original.description}</div>
          {row.original.clientReference && (
            <div className="text-xs text-muted">{row.original.clientReference}</div>
          )}
        </div>
      ),
    },
    {
      id: 'tipo',
      header: 'Tipo',
      enableSorting: false,
      cell: ({ row }) => row.original.sampleType.name,
    },
    {
      id: 'cliente',
      header: 'Cliente',
      enableSorting: false,
      cell: ({ row }) => row.original.client.legalName,
    },
    {
      id: 'ot',
      header: 'OT',
      enableSorting: false,
      cell: ({ row }) => row.original.workOrder.folio,
    },
    {
      accessorKey: 'receivedAt',
      header: 'Recepción',
      cell: ({ row }) => formatDateTime(row.original.receivedAt),
    },
    {
      id: 'ensayos',
      header: 'Ensayos',
      enableSorting: false,
      cell: ({ row }) => row.original._count?.testRuns ?? 0,
    },
    {
      accessorKey: 'status',
      header: 'Estado',
      cell: ({ row }) => <StatusPill status={row.original.status} />,
    },
  ];
  return (
    <RequirePermission code="muestras:ver">
      <PageHeader
        title="Muestras"
        description="Recepción, identificación y cadena de custodia."
        actions={
          can('muestras:crear') && (
            <Button onClick={() => setReceiving(true)}>
              <PackagePlus /> Recepcionar muestra
            </Button>
          )
        }
      />
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_200px]">
        <Input
          placeholder="Buscar por código, descripción, identificación o cliente"
          value={list.q}
          onChange={(e) => list.setQ(e.target.value)}
          aria-label="Buscar muestras"
        />
        <NativeSelect
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Filtrar por estado"
        >
          <option value="">Todos los estados</option>
          {['RECIBIDA', 'EN_ENSAYO', 'ENSAYADA', 'DESCARTADA', 'ANULADA'].map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL(s)}
            </option>
          ))}
        </NativeSelect>
      </div>
      <DataTable
        columns={cols}
        {...list.table}
        onRowClick={(s) => router.push(`/muestras/${s.id}`)}
        emptyTitle="Sin muestras"
        emptyDescription="Las muestras se reciben contra una OT aprobada o en ejecución."
      />
      <ReceiveDialog
        open={receiving}
        onOpenChange={setReceiving}
        onDone={async (s) => {
          toast.success(`Muestra ${s.code} recepcionada`);
          await qc.invalidateQueries({ queryKey: ['samples'] });
          router.push(`/muestras/${s.id}`);
        }}
      />
    </RequirePermission>
  );
}
