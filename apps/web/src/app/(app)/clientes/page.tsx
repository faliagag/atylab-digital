'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { formatRut } from '@atylab/validation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, NativeSelect } from '@/components/ui/input';
import { useList } from '@/features/common/use-list';
import { ClientForm } from '@/features/commercial/client-form';
import { StatusPill } from '@/features/commercial/status';
import type { ClientRow } from '@/features/commercial/types';

export default function ClientsPage() {
  const { can } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();
  const [status, setStatus] = React.useState('ACTIVO');
  const [creating, setCreating] = React.useState(false);
  const list = useList<ClientRow>('clients', '/clients', {
    sort: [{ id: 'legalName', desc: false }],
    filters: { status },
  });

  const columns: ColumnDef<ClientRow, unknown>[] = [
    {
      accessorKey: 'legalName',
      header: 'Razón social',
      cell: ({ row }) => (
        <div>
          <div className="font-medium">{row.original.legalName}</div>
          {row.original.tradeName && (
            <div className="text-xs text-muted">{row.original.tradeName}</div>
          )}
        </div>
      ),
    },
    { accessorKey: 'rut', header: 'RUT', cell: ({ row }) => formatRut(row.original.rut) },
    { accessorKey: 'region', header: 'Región', cell: ({ row }) => row.original.region ?? '—' },
    {
      id: 'contacto',
      header: 'Contacto principal',
      enableSorting: false,
      cell: ({ row }) => row.original.contacts?.[0]?.fullName ?? '—',
    },
    {
      id: 'obras',
      header: 'Obras',
      enableSorting: false,
      cell: ({ row }) => row.original._count?.projects ?? 0,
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
      const c = await api<ClientRow>('/clients', { method: 'POST', body: v });
      toast.success('Cliente creado');
      setCreating(false);
      await qc.invalidateQueries({ queryKey: ['clients'] });
      router.push(`/clientes/${c.id}`);
    } catch (e) {
      toastError(e);
    }
  }

  return (
    <RequirePermission code="clientes:ver">
      <PageHeader
        title="Clientes"
        description="Empresas y organizaciones a las que ATYLAB presta servicios."
        actions={
          can('clientes:crear') && (
            <Button onClick={() => setCreating(true)}>
              <Plus /> Nuevo cliente
            </Button>
          )
        }
      />
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_180px]">
        <Input
          placeholder="Buscar por razón social, nombre o RUT"
          value={list.q}
          onChange={(e) => list.setQ(e.target.value)}
          aria-label="Buscar clientes"
        />
        <NativeSelect
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Filtrar por estado"
        >
          <option value="">Todos</option>
          <option value="ACTIVO">Activos</option>
          <option value="INACTIVO">Inactivos</option>
        </NativeSelect>
      </div>
      <DataTable
        columns={columns}
        {...list.table}
        onRowClick={(c) => router.push(`/clientes/${c.id}`)}
        emptyTitle="Sin clientes"
        emptyDescription="Registre el primer cliente con el botón «Nuevo cliente»."
      />
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent
          wide
          title="Nuevo cliente"
          description="El RUT se valida con dígito verificador y no puede repetirse."
        >
          <ClientForm onSubmit={create} onCancel={() => setCreating(false)} />
        </DialogContent>
      </Dialog>
    </RequirePermission>
  );
}
