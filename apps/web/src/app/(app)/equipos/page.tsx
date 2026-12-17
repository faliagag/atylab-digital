'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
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
import { StatusPill } from '@/features/commercial/status';
import { EquipmentForm } from '@/features/equipment/equipment-form';
import { FitnessBadge } from '@/features/equipment/fitness-badge';
import type { EquipmentRow } from '@/features/equipment/types';

export default function EquipmentPage() {
  const { can } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();
  const [status, setStatus] = React.useState('');
  const [apto, setApto] = React.useState('');
  const [category, setCategory] = React.useState('');
  const [creating, setCreating] = React.useState(false);
  const categories = useQuery({
    queryKey: ['equipment', 'categories'],
    queryFn: () => api<string[]>('/equipment/categories'),
  });
  const list = useList<EquipmentRow>('equipment', '/equipment', {
    sort: [{ id: 'code', desc: false }],
    filters: { status, apto, category },
  });
  const columns: ColumnDef<EquipmentRow, unknown>[] = [
    {
      accessorKey: 'code',
      header: 'Código',
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.code}</span>,
    },
    {
      accessorKey: 'name',
      header: 'Equipo',
      cell: ({ row }) => (
        <div>
          <div className="font-medium">{row.original.name}</div>
          <div className="text-xs text-muted">
            {[row.original.brand, row.original.model, row.original.serialNumber]
              .filter(Boolean)
              .join(' · ')}
          </div>
        </div>
      ),
    },
    { accessorKey: 'category', header: 'Categoría' },
    {
      id: 'sucursal',
      header: 'Sucursal',
      enableSorting: false,
      cell: ({ row }) => row.original.branch?.name ?? '—',
    },
    {
      id: 'calibracion',
      header: 'Vence calibración',
      enableSorting: false,
      cell: ({ row }) =>
        row.original.requiresCalibration
          ? formatDay(row.original.fitness.calibrationDueAt) || '—'
          : 'No aplica',
    },
    {
      accessorKey: 'status',
      header: 'Estado',
      cell: ({ row }) => <StatusPill status={row.original.status} />,
    },
    {
      id: 'apto',
      header: 'Aptitud',
      enableSorting: false,
      cell: ({ row }) => <FitnessBadge fitness={row.original.fitness} />,
    },
  ];
  async function create(v: Record<string, unknown>) {
    try {
      const e = await api<EquipmentRow>('/equipment', { method: 'POST', body: v });
      toast.success(`Equipo ${e.code} registrado`);
      setCreating(false);
      await qc.invalidateQueries({ queryKey: ['equipment'] });
      router.push(`/equipos/${e.id}`);
    } catch (e) {
      toastError(e);
    }
  }
  return (
    <RequirePermission code="equipos:ver">
      <PageHeader
        title="Equipos"
        description="Inventario de equipos de medición y ensayo, con su aptitud de uso calculada."
        actions={
          can('equipos:crear') && (
            <Button onClick={() => setCreating(true)}>
              <Plus /> Nuevo equipo
            </Button>
          )
        }
      />
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_180px_180px_160px]">
        <Input
          placeholder="Buscar por código, nombre, marca o serie"
          value={list.q}
          onChange={(e) => list.setQ(e.target.value)}
          aria-label="Buscar equipos"
        />
        <NativeSelect
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Filtrar por categoría"
        >
          <option value="">Todas las categorías</option>
          {(categories.data ?? []).map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Filtrar por estado"
        >
          <option value="">Todos los estados</option>
          <option value="OPERATIVO">Operativo</option>
          <option value="FUERA_DE_SERVICIO">Fuera de servicio</option>
          <option value="DADO_DE_BAJA">Dado de baja</option>
        </NativeSelect>
        <NativeSelect
          value={apto}
          onChange={(e) => setApto(e.target.value)}
          aria-label="Filtrar por aptitud"
        >
          <option value="">Apto y no apto</option>
          <option value="true">Sólo aptos</option>
          <option value="false">Sólo no aptos</option>
        </NativeSelect>
      </div>
      <DataTable
        columns={columns}
        {...list.table}
        onRowClick={(e) => router.push(`/equipos/${e.id}`)}
        emptyTitle="Sin equipos"
        emptyDescription="Registre los equipos que se usan en los ensayos."
      />
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent
          wide
          title="Nuevo equipo"
          description="La aptitud se calcula con el estado y las calibraciones aprobadas."
        >
          <EquipmentForm onSubmit={create} onCancel={() => setCreating(false)} />
        </DialogContent>
      </Dialog>
    </RequirePermission>
  );
}
