'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { formatDay } from '@atylab/validation';
import { useAuth } from '@/lib/auth';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, NativeSelect } from '@/components/ui/input';
import { useList } from '@/features/common/use-list';
import { StatusPill } from '@/features/commercial/status';
import { NC_SOURCE, useSend } from '@/features/quality/common';
import { NcForm } from '@/features/quality/nc-form';
import type { NcRow } from '@/features/quality/types';

export default function NonconformitiesPage() {
  const { can } = useAuth();
  const router = useRouter();
  const send = useSend();
  const [status, setStatus] = React.useState('');
  const [source, setSource] = React.useState('');
  const [creating, setCreating] = React.useState(false);
  const list = useList<NcRow>('quality-nc', '/nonconformities', { filters: { status, source } });
  const columns: ColumnDef<NcRow, unknown>[] = [
    {
      accessorKey: 'code',
      header: 'Folio',
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.code}</span>,
    },
    {
      id: 'title',
      header: 'No conformidad',
      enableSorting: false,
      cell: ({ row }) => (
        <div>
          <div className="font-medium">{row.original.title}</div>
          <div className="text-xs text-muted">
            {[NC_SOURCE[row.original.source], row.original.area].filter(Boolean).join(' · ')}
          </div>
        </div>
      ),
    },
    {
      accessorKey: 'detectedAt',
      header: 'Detectada',
      cell: ({ row }) => formatDay(row.original.detectedAt),
    },
    {
      id: 'acciones',
      header: 'Acciones',
      enableSorting: false,
      cell: ({ row }) => {
        const r = row.original;
        if (!r.actionsTotal) return <span className="text-muted">—</span>;
        return (
          <span className="flex flex-wrap items-center gap-1 text-xs">
            {r.actionsOpen} abiertas de {r.actionsTotal}
            {r.actionsOverdue > 0 && <Badge tone="danger">{r.actionsOverdue} vencidas</Badge>}
          </span>
        );
      },
    },
    {
      id: 'registro',
      header: 'Registró',
      enableSorting: false,
      cell: ({ row }) => row.original.createdBy?.fullName ?? '—',
    },
    {
      accessorKey: 'status',
      header: 'Estado',
      cell: ({ row }) => <StatusPill status={row.original.status} />,
    },
  ];
  async function create(v: Record<string, unknown>) {
    const nc = (await send('/nonconformities', v, 'No conformidad registrada')) as {
      id: string;
    } | null;
    if (nc) {
      setCreating(false);
      router.push(`/no-conformidades/${nc.id}`);
    }
  }
  return (
    <RequirePermission code="no_conformidades:ver">
      <PageHeader
        title="No conformidades"
        description="Trabajo no conforme y desviaciones del sistema de gestión, con su tratamiento y acciones correctivas (ISO/IEC 17025 §7.10 y §8.7)."
        actions={
          can('no_conformidades:crear') && (
            <Button onClick={() => setCreating(true)}>
              <Plus /> Nueva no conformidad
            </Button>
          )
        }
      />
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_200px_200px]">
        <Input
          placeholder="Buscar por folio, título o área"
          value={list.q}
          onChange={(e) => list.setQ(e.target.value)}
          aria-label="Buscar no conformidades"
        />
        <NativeSelect
          value={source}
          onChange={(e) => setSource(e.target.value)}
          aria-label="Filtrar por origen"
        >
          <option value="">Todos los orígenes</option>
          {Object.entries(NC_SOURCE).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Filtrar por estado"
        >
          <option value="">Todos los estados</option>
          <option value="ABIERTA">Abierta</option>
          <option value="EN_TRATAMIENTO">En tratamiento</option>
          <option value="CERRADA">Cerrada</option>
          <option value="ANULADA">Anulada</option>
        </NativeSelect>
      </div>
      <DataTable
        columns={columns}
        {...list.table}
        onRowClick={(r) => router.push(`/no-conformidades/${r.id}`)}
        emptyTitle="Sin no conformidades"
        emptyDescription="Registre el trabajo no conforme o las desviaciones detectadas."
      />
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent
          wide
          title="Nueva no conformidad"
          description="Se registra con folio correlativo. Su cierre lo hace una persona distinta de quien la registra."
        >
          <NcForm onSubmit={create} onCancel={() => setCreating(false)} />
        </DialogContent>
      </Dialog>
    </RequirePermission>
  );
}
