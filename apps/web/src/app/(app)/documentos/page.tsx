'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { formatDay } from '@atylab/validation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, NativeSelect } from '@/components/ui/input';
import { useList } from '@/features/common/use-list';
import { DocumentForm } from '@/features/reports/document-form';
import { DOC_TYPE, type DocumentRow } from '@/features/reports/documents';

export default function DocumentsPage() {
  const { can } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();
  const [type, setType] = React.useState('');
  const [active, setActive] = React.useState('true');
  const [creating, setCreating] = React.useState(false);
  const list = useList<DocumentRow>('documents', '/documents', {
    sort: [{ id: 'code', desc: false }],
    filters: { type, active },
  });
  const columns: ColumnDef<DocumentRow, unknown>[] = [
    {
      accessorKey: 'code',
      header: 'Código',
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.code}</span>,
    },
    {
      accessorKey: 'title',
      header: 'Documento',
      cell: ({ row }) => (
        <div>
          <div className="font-medium">{row.original.title}</div>
          <div className="text-xs text-muted">
            {[DOC_TYPE[row.original.type], row.original.area].filter(Boolean).join(' · ')}
          </div>
        </div>
      ),
    },
    {
      id: 'vigente',
      header: 'Versión vigente',
      enableSorting: false,
      cell: ({ row }) =>
        row.original.current ? (
          `v${row.original.current.number} desde ${formatDay(row.original.current.effectiveAt)}`
        ) : (
          <span className="text-muted">Sin versión vigente</span>
        ),
    },
    {
      id: 'estado',
      header: 'Situación',
      enableSorting: false,
      cell: ({ row }) => (
        <span className="flex flex-wrap gap-1">
          {!row.original.active && <Badge>Retirado</Badge>}
          {row.original.pendingDrafts > 0 && <Badge tone="warning">Versión por aprobar</Badge>}
          {row.original.reviewOverdue && <Badge tone="danger">Revisión vencida</Badge>}
        </span>
      ),
    },
    {
      id: 'responsable',
      header: 'Responsable',
      enableSorting: false,
      cell: ({ row }) => row.original.owner?.fullName ?? '—',
    },
  ];
  return (
    <RequirePermission code="documentos:ver">
      <PageHeader
        title="Gestión documental"
        description="Listado maestro de documentos controlados: cada versión la aprueba una persona distinta de quien la sube."
        actions={
          can('documentos:crear') && (
            <Button onClick={() => setCreating(true)}>
              <Plus /> Nuevo documento
            </Button>
          )
        }
      />
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_200px_160px]">
        <Input
          placeholder="Buscar por código, título o área"
          value={list.q}
          onChange={(e) => list.setQ(e.target.value)}
          aria-label="Buscar documentos"
        />
        <NativeSelect
          value={type}
          onChange={(e) => setType(e.target.value)}
          aria-label="Filtrar por tipo"
        >
          <option value="">Todos los tipos</option>
          {Object.entries(DOC_TYPE).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          value={active}
          onChange={(e) => setActive(e.target.value)}
          aria-label="Filtrar vigencia"
        >
          <option value="true">En uso</option>
          <option value="false">Retirados</option>
          <option value="">Todos</option>
        </NativeSelect>
      </div>
      <DataTable
        columns={columns}
        {...list.table}
        onRowClick={(d) => router.push(`/documentos/${d.id}`)}
        emptyTitle="Sin documentos"
        emptyDescription="Registre los procedimientos, instructivos y formularios del sistema de gestión."
      />
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent
          wide
          title="Nuevo documento controlado"
          description="Después de registrarlo, suba su primera versión para aprobación."
        >
          <DocumentForm
            onCancel={() => setCreating(false)}
            onSubmit={async (v) => {
              try {
                const d = await api<{ id: string; code: string }>('/documents', {
                  method: 'POST',
                  body: v,
                });
                toast.success(`Documento ${d.code} registrado`);
                await qc.invalidateQueries({ queryKey: ['documents'] });
                router.push(`/documentos/${d.id}`);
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
