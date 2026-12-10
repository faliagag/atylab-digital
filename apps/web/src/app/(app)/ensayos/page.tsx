'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import type { ColumnDef } from '@tanstack/react-table';
import { formatDateTime } from '@atylab/validation';
import { useAuth } from '@/lib/auth';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { DataTable } from '@/components/ui/data-table';
import { Input, NativeSelect } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useList } from '@/features/common/use-list';
import { StatusPill, STATUS_LABEL } from '@/features/commercial/status';
import type { TestRun } from '@/features/lab/types';

type View = 'mios' | 'revision' | 'todos';

export default function TestRunsPage() {
  const { can } = useAuth();
  const router = useRouter();
  const canReview = can('resultados:aprobar');
  const [view, setView] = React.useState<View>('mios');
  const [status, setStatus] = React.useState('');
  const filters =
    view === 'mios'
      ? { mine: 'true', status }
      : view === 'revision'
        ? { status: 'REGISTRADO' }
        : { status };
  const list = useList<TestRun>('test-runs', '/test-runs', {
    sort: [{ id: 'createdAt', desc: true }],
    filters,
  });
  const cols: ColumnDef<TestRun, unknown>[] = [
    {
      accessorKey: 'code',
      header: 'Código',
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.code}</span>,
    },
    {
      id: 'muestra',
      header: 'Muestra',
      enableSorting: false,
      cell: ({ row }) => (
        <div>
          <div className="font-mono text-xs">{row.original.sample.code}</div>
          <div className="text-xs text-muted">{row.original.sample.client.legalName}</div>
        </div>
      ),
    },
    {
      id: 'metodo',
      header: 'Método',
      enableSorting: false,
      cell: ({ row }) =>
        `${row.original.methodVersion.method.code} · ${row.original.methodVersion.method.name} (v${row.original.methodVersion.number})`,
    },
    {
      id: 'asignado',
      header: 'Asignado a',
      enableSorting: false,
      cell: ({ row }) =>
        row.original.assignedTo?.fullName ?? <span className="text-warning">Sin asignar</span>,
    },
    {
      accessorKey: 'createdAt',
      header: 'Creado',
      cell: ({ row }) => formatDateTime(row.original.createdAt),
    },
    {
      accessorKey: 'recordedAt',
      header: 'Registrado',
      cell: ({ row }) => (row.original.recordedAt ? formatDateTime(row.original.recordedAt) : '—'),
    },
    {
      accessorKey: 'status',
      header: 'Estado',
      cell: ({ row }) => <StatusPill status={row.original.status} />,
    },
  ];
  return (
    <RequirePermission code="ensayos:ver">
      <PageHeader
        title="Ensayos"
        description="Bandeja de trabajo: registro de datos, cálculo y revisión independiente."
      />
      <Tabs value={view} onValueChange={(v) => setView(v as View)}>
        <TabsList className="mb-4">
          <TabsTrigger value="mios">Mis ensayos</TabsTrigger>
          {canReview && <TabsTrigger value="revision">Por revisar</TabsTrigger>}
          <TabsTrigger value="todos">Todos</TabsTrigger>
        </TabsList>
      </Tabs>
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_200px]">
        <Input
          placeholder="Buscar por código, muestra o método"
          value={list.q}
          onChange={(e) => list.setQ(e.target.value)}
          aria-label="Buscar ensayos"
        />
        {view !== 'revision' && (
          <NativeSelect
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            aria-label="Filtrar por estado"
          >
            <option value="">Todos los estados</option>
            {['PENDIENTE', 'EN_PROCESO', 'REGISTRADO', 'RECHAZADO', 'APROBADO', 'ANULADO'].map(
              (s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL(s)}
                </option>
              ),
            )}
          </NativeSelect>
        )}
      </div>
      <DataTable
        columns={cols}
        {...list.table}
        onRowClick={(r) => router.push(`/ensayos/${r.id}`)}
        emptyTitle="Sin ensayos"
        emptyDescription={
          view === 'mios' ? 'No tiene ensayos asignados.' : 'No hay ensayos en esta vista.'
        }
      />
    </RequirePermission>
  );
}
