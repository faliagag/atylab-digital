'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { formatDay } from '@atylab/validation';
import { useAuth } from '@/lib/auth';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { NativeSelect } from '@/components/ui/input';
import { useList } from '@/features/common/use-list';
import { StatusPill } from '@/features/commercial/status';
import { AuditForm } from '@/features/quality/audit-form';
import { useSend } from '@/features/quality/common';
import type { AuditRow } from '@/features/quality/types';

export default function AuditsPage() {
  const { can } = useAuth();
  const router = useRouter();
  const send = useSend();
  const [status, setStatus] = React.useState('');
  const [creating, setCreating] = React.useState(false);
  const list = useList<AuditRow>('quality-audits', '/quality/audits', { filters: { status } });
  const columns: ColumnDef<AuditRow, unknown>[] = [
    {
      accessorKey: 'code',
      header: 'Folio',
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.code}</span>,
    },
    {
      id: 'title',
      header: 'Auditoría',
      enableSorting: false,
      cell: ({ row }) => (
        <div>
          <div className="font-medium">{row.original.title}</div>
          {row.original.area && <div className="text-xs text-muted">{row.original.area}</div>}
        </div>
      ),
    },
    {
      accessorKey: 'plannedDate',
      header: 'Fecha',
      cell: ({ row }) => formatDay(row.original.plannedDate),
    },
    {
      id: 'lead',
      header: 'Auditor líder',
      enableSorting: false,
      cell: ({ row }) => row.original.leadAuditor.fullName,
    },
    {
      id: 'hallazgos',
      header: 'Hallazgos',
      enableSorting: false,
      cell: ({ row }) => row.original._count.findings,
    },
    {
      accessorKey: 'status',
      header: 'Estado',
      cell: ({ row }) => <StatusPill status={row.original.status} />,
    },
  ];
  async function create(v: Record<string, unknown>) {
    const a = (await send('/quality/audits', v, 'Auditoría planificada')) as { id: string } | null;
    if (a) {
      setCreating(false);
      router.push(`/auditorias/${a.id}`);
    }
  }
  return (
    <RequirePermission code="auditorias:ver">
      <PageHeader
        title="Auditorías internas"
        description="Programa de auditorías internas, hallazgos y conclusiones (ISO/IEC 17025 §8.8)."
        actions={
          can('auditorias:crear') && (
            <Button onClick={() => setCreating(true)}>
              <Plus /> Planificar auditoría
            </Button>
          )
        }
      />
      <div className="mb-4 grid gap-2 sm:grid-cols-[220px]">
        <NativeSelect
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Estado"
        >
          <option value="">Todos los estados</option>
          <option value="PLANIFICADA">Planificada</option>
          <option value="EN_EJECUCION">En ejecución</option>
          <option value="CERRADA">Cerrada</option>
          <option value="ANULADA">Anulada</option>
        </NativeSelect>
      </div>
      <DataTable
        columns={columns}
        {...list.table}
        onRowClick={(a) => router.push(`/auditorias/${a.id}`)}
        emptyTitle="Sin auditorías"
        emptyDescription="Planifique el programa de auditorías internas del año."
      />
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent wide title="Planificar auditoría interna">
          <AuditForm onSubmit={create} onCancel={() => setCreating(false)} />
        </DialogContent>
      </Dialog>
    </RequirePermission>
  );
}
