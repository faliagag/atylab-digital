'use client';
import * as React from 'react';
import Link from 'next/link';
import type { ColumnDef } from '@tanstack/react-table';
import { formatDay } from '@atylab/validation';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { DataTable } from '@/components/ui/data-table';
import { NativeSelect } from '@/components/ui/input';
import { useList } from '@/features/common/use-list';
import { StatusPill } from '@/features/commercial/status';
import { ActionButtons } from '@/features/quality/action-buttons';
import type { CorrectiveAction } from '@/features/quality/types';

export default function CorrectiveActionsPage() {
  const [status, setStatus] = React.useState('');
  const [view, setView] = React.useState('');
  const list = useList<CorrectiveAction>('quality-ca', '/corrective-actions', {
    sort: [{ id: 'dueDate', desc: false }],
    filters: {
      status: view === 'overdue' ? undefined : status,
      overdue: view === 'overdue' ? 'true' : undefined,
      mine: view === 'mine' ? 'true' : undefined,
    },
  });
  const columns: ColumnDef<CorrectiveAction, unknown>[] = [
    {
      accessorKey: 'code',
      header: 'Folio',
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.code}</span>,
    },
    {
      id: 'accion',
      header: 'Acción',
      enableSorting: false,
      cell: ({ row }) => (
        <div>
          <div className="whitespace-pre-wrap">{row.original.description}</div>
          <Link
            className="text-xs text-secondary hover:underline"
            href={`/no-conformidades/${row.original.nonconformity.id}`}
            onClick={(e) => e.stopPropagation()}
          >
            {row.original.nonconformity.code} · {row.original.nonconformity.title}
          </Link>
        </div>
      ),
    },
    {
      id: 'responsable',
      header: 'Responsable',
      enableSorting: false,
      cell: ({ row }) => row.original.responsible.fullName,
    },
    {
      accessorKey: 'dueDate',
      header: 'Plazo',
      cell: ({ row }) => (
        <span className="flex items-center gap-1">
          {formatDay(row.original.dueDate)}
          {row.original.overdue && <Badge tone="danger">Vencida</Badge>}
        </span>
      ),
    },
    {
      accessorKey: 'status',
      header: 'Estado',
      cell: ({ row }) => <StatusPill status={row.original.status} />,
    },
    {
      id: 'ops',
      header: '',
      enableSorting: false,
      cell: ({ row }) => <ActionButtons a={row.original} />,
    },
  ];
  return (
    <RequirePermission code="acciones_correctivas:ver">
      <PageHeader
        title="Acciones correctivas"
        description="Seguimiento de las acciones de las no conformidades: implementación por el responsable y verificación de eficacia por otra persona (§8.7)."
      />
      <div className="mb-4 grid gap-2 sm:grid-cols-[220px_220px]">
        <NativeSelect value={view} onChange={(e) => setView(e.target.value)} aria-label="Vista">
          <option value="">Todas</option>
          <option value="mine">Asignadas a mí</option>
          <option value="overdue">Sólo vencidas</option>
        </NativeSelect>
        <NativeSelect
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Filtrar por estado"
          disabled={view === 'overdue'}
        >
          <option value="">Todos los estados</option>
          <option value="PENDIENTE">Pendiente</option>
          <option value="IMPLEMENTADA">Implementada</option>
          <option value="EFICAZ">Eficaz</option>
          <option value="NO_EFICAZ">No eficaz</option>
          <option value="ANULADA">Anulada</option>
        </NativeSelect>
      </div>
      <DataTable
        columns={columns}
        {...list.table}
        emptyTitle="Sin acciones"
        emptyDescription="Las acciones se planifican desde cada no conformidad."
      />
    </RequirePermission>
  );
}
