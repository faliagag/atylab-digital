'use client';
import { useRouter } from 'next/navigation';
import type { ColumnDef } from '@tanstack/react-table';
import { formatDateTime, formatDecimal } from '@atylab/validation';
import { useAuth } from '@/lib/auth';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { DataTable } from '@/components/ui/data-table';
import { Input } from '@/components/ui/input';
import { useList } from '@/features/common/use-list';
import type { TestRun } from '@/features/lab/types';

export default function ResultsPage() {
  const router = useRouter();
  const { can } = useAuth();
  const list = useList<TestRun & { reviewedAt: string }>('test-results', '/test-results', {
    sort: [{ id: 'reviewedAt', desc: true }],
  });
  const cols: ColumnDef<TestRun & { reviewedAt: string }, unknown>[] = [
    {
      accessorKey: 'code',
      header: 'Ensayo',
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.code}</span>,
    },
    {
      id: 'muestra',
      header: 'Muestra',
      enableSorting: false,
      cell: ({ row }) => (
        <div>
          <div className="font-mono text-xs">{row.original.sample.code}</div>
          <div className="text-xs text-muted">{row.original.sample.clientReference ?? ''}</div>
        </div>
      ),
    },
    {
      id: 'cliente',
      header: 'Cliente',
      enableSorting: false,
      cell: ({ row }) => row.original.sample.client.legalName,
    },
    {
      id: 'metodo',
      header: 'Método',
      enableSorting: false,
      cell: ({ row }) => (
        <div>
          {row.original.methodVersion.method.name}{' '}
          <span className="text-xs text-muted">v{row.original.methodVersion.number}</span>
          {row.original.methodVersion.method.normReference && (
            <div className="text-xs text-muted">
              {row.original.methodVersion.method.normReference}
            </div>
          )}
        </div>
      ),
    },
    {
      id: 'resultados',
      header: 'Resultados',
      enableSorting: false,
      cell: ({ row }) => (
        <div className="space-y-0.5">
          {row.original.results?.map((r) => (
            <div key={r.key}>
              <span className="text-muted">{r.label}:</span>{' '}
              <strong className="tabular-nums">{formatDecimal(r.value, r.decimals)}</strong>{' '}
              {r.unit}
            </div>
          ))}
        </div>
      ),
    },
    {
      id: 'personas',
      header: 'Ejecutó / revisó',
      enableSorting: false,
      cell: ({ row }) => (
        <div className="text-xs">
          {row.original.performedBy?.fullName ?? '—'}
          <br />
          {row.original.reviewedBy?.fullName ?? '—'}
        </div>
      ),
    },
    {
      accessorKey: 'reviewedAt',
      header: 'Aprobado',
      cell: ({ row }) => formatDateTime(row.original.reviewedAt),
    },
  ];
  return (
    <RequirePermission code="resultados:ver">
      <PageHeader
        title="Resultados"
        description="Resultados aprobados vigentes. Los informes se emiten en la Fase 5."
      />
      <Input
        className="mb-4 max-w-md"
        placeholder="Buscar por ensayo, muestra o cliente"
        value={list.q}
        onChange={(e) => list.setQ(e.target.value)}
        aria-label="Buscar resultados"
      />
      <DataTable
        columns={cols}
        {...list.table}
        onRowClick={can('ensayos:ver') ? (r) => router.push(`/ensayos/${r.id}`) : undefined}
        emptyTitle="Sin resultados aprobados"
      />
    </RequirePermission>
  );
}
