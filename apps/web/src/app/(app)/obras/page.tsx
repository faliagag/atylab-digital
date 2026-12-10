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
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, NativeSelect } from '@/components/ui/input';
import { useList } from '@/features/common/use-list';
import { ProjectForm } from '@/features/commercial/project-form';
import { StatusPill } from '@/features/commercial/status';
import type { Project } from '@/features/commercial/types';

export default function ProjectsPage() {
  const { can } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();
  const [status, setStatus] = React.useState('');
  const [creating, setCreating] = React.useState(false);
  const list = useList<Project>('projects', '/projects', {
    sort: [{ id: 'createdAt', desc: true }],
    filters: { status },
  });
  const columns: ColumnDef<Project, unknown>[] = [
    {
      accessorKey: 'code',
      header: 'Código',
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.code}</span>,
    },
    {
      accessorKey: 'name',
      header: 'Obra',
      cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
    },
    {
      id: 'cliente',
      header: 'Cliente',
      enableSorting: false,
      cell: ({ row }) => row.original.client.legalName,
    },
    {
      id: 'mandante',
      header: 'Mandante',
      enableSorting: false,
      cell: ({ row }) => row.original.principal ?? '—',
    },
    {
      accessorKey: 'startDate',
      header: 'Inicio',
      cell: ({ row }) => formatDay(row.original.startDate) || '—',
    },
    {
      id: 'ot',
      header: 'OT',
      enableSorting: false,
      cell: ({ row }) => row.original._count?.workOrders ?? 0,
    },
    {
      id: 'estado',
      header: 'Estado',
      enableSorting: false,
      cell: ({ row }) => <StatusPill status={row.original.status} />,
    },
  ];
  async function create(v: Record<string, unknown>) {
    try {
      const p = await api<Project>('/projects', { method: 'POST', body: v });
      toast.success(`Obra ${p.code} creada`);
      setCreating(false);
      await qc.invalidateQueries({ queryKey: ['projects'] });
      router.push(`/obras/${p.id}`);
    } catch (e) {
      toastError(e);
    }
  }
  return (
    <RequirePermission code="obras:ver">
      <PageHeader
        title="Obras y proyectos"
        description="Obras de los clientes donde se toman muestras y ejecutan servicios."
        actions={
          can('obras:crear') && (
            <Button onClick={() => setCreating(true)}>
              <Plus /> Nueva obra
            </Button>
          )
        }
      />
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_200px]">
        <Input
          placeholder="Buscar por nombre, código o mandante"
          value={list.q}
          onChange={(e) => list.setQ(e.target.value)}
          aria-label="Buscar obras"
        />
        <NativeSelect
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Filtrar por estado"
        >
          <option value="">Todos los estados</option>
          {['PLANIFICADA', 'ACTIVA', 'SUSPENDIDA', 'FINALIZADA', 'ANULADA'].map((s) => (
            <option key={s} value={s}>
              {s.charAt(0) + s.slice(1).toLowerCase()}
            </option>
          ))}
        </NativeSelect>
      </div>
      <DataTable
        columns={columns}
        {...list.table}
        onRowClick={(p) => router.push(`/obras/${p.id}`)}
        emptyTitle="Sin obras"
        emptyDescription="Registre una obra asociada a un cliente."
      />
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent
          wide
          title="Nueva obra"
          description="El código ATY-OB se asigna automáticamente."
        >
          <ProjectForm onSubmit={create} onCancel={() => setCreating(false)} />
        </DialogContent>
      </Dialog>
    </RequirePermission>
  );
}
