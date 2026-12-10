'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EntityForm, emptyToNull, type FieldSpec } from '@/features/common/entity-form';
import { MiniTable } from '@/features/common/detail';
import { useList } from '@/features/common/use-list';
import type { SampleType, TestMethod } from '@/features/lab/types';

const CODE = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9.-]{1,29}$/, 'Mayúsculas, números, punto y guion (2–30)');

const methodSchema = z.object({
  code: CODE,
  name: z.string().trim().min(3, 'Mínimo 3 caracteres').max(200),
  area: z.string().trim().min(2, 'Indique el área').max(80),
  normReference: z.string().trim().max(300),
  description: z.string().trim().max(2000),
});
const METHOD_FIELDS: FieldSpec<z.input<typeof methodSchema>>[] = [
  { name: 'code', label: 'Código' },
  { name: 'area', label: 'Área', placeholder: 'Hormigón, Suelos, Asfalto…' },
  { name: 'name', label: 'Nombre del ensayo', full: true },
  {
    name: 'normReference',
    label: 'Norma o procedimiento de referencia',
    full: true,
    hint: 'Tal como la aplica el laboratorio, con edición o año.',
  },
  { name: 'description', label: 'Descripción / alcance', type: 'textarea', full: true },
];
const typeSchema = z.object({
  code: CODE,
  name: z.string().trim().min(3, 'Mínimo 3 caracteres').max(160),
  material: z.string().trim().min(2, 'Indique el material').max(80),
  description: z.string().trim().max(2000),
  requirements: z.string().trim().max(2000),
});
const TYPE_FIELDS: FieldSpec<z.input<typeof typeSchema>>[] = [
  { name: 'code', label: 'Código' },
  { name: 'material', label: 'Material' },
  { name: 'name', label: 'Nombre', full: true },
  { name: 'description', label: 'Descripción', type: 'textarea' },
  { name: 'requirements', label: 'Requisitos de recepción y conservación', type: 'textarea' },
];

export default function LaboratoryPage() {
  return (
    <RequirePermission code="laboratorio:ver">
      <PageHeader
        title="Laboratorio"
        description="Configuración técnica: métodos de ensayo con fórmulas versionadas y tipos de muestra."
      />
      <Tabs defaultValue="metodos">
        <TabsList className="mb-4">
          <TabsTrigger value="metodos">Métodos de ensayo</TabsTrigger>
          <TabsTrigger value="tipos">Tipos de muestra</TabsTrigger>
        </TabsList>
        <TabsContent value="metodos">
          <Methods />
        </TabsContent>
        <TabsContent value="tipos">
          <SampleTypes />
        </TabsContent>
      </Tabs>
    </RequirePermission>
  );
}

function Methods() {
  const { can } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();
  const [creating, setCreating] = React.useState(false);
  const list = useList<TestMethod>('test-methods', '/test-methods', {
    sort: [{ id: 'code', desc: false }],
  });
  const cols: ColumnDef<TestMethod, unknown>[] = [
    {
      accessorKey: 'code',
      header: 'Código',
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.code}</span>,
    },
    {
      accessorKey: 'name',
      header: 'Ensayo',
      cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
    },
    { accessorKey: 'area', header: 'Área' },
    {
      id: 'norma',
      header: 'Referencia',
      enableSorting: false,
      cell: ({ row }) => row.original.normReference ?? '—',
    },
    {
      id: 'version',
      header: 'Versión vigente',
      enableSorting: false,
      cell: ({ row }) =>
        row.original.currentVersion ? (
          `v${row.original.currentVersion.number}`
        ) : (
          <span className="text-warning">Sin versión vigente</span>
        ),
    },
    {
      id: 'borrador',
      header: '',
      enableSorting: false,
      cell: ({ row }) => row.original.hasDraft && <Badge tone="warning">Borrador pendiente</Badge>,
    },
    {
      id: 'estado',
      header: 'Estado',
      enableSorting: false,
      cell: ({ row }) => (
        <Badge tone={row.original.active ? 'success' : 'neutral'}>
          {row.original.active ? 'Activo' : 'Inactivo'}
        </Badge>
      ),
    },
  ];
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <Input
          className="max-w-md"
          placeholder="Buscar por código, nombre o norma"
          value={list.q}
          onChange={(e) => list.setQ(e.target.value)}
          aria-label="Buscar métodos"
        />
        <div className="flex-1" />
        {can('ensayos:administrar', 'global') && (
          <Button onClick={() => setCreating(true)}>
            <Plus /> Nuevo método
          </Button>
        )}
      </div>
      <DataTable
        columns={cols}
        {...list.table}
        onRowClick={(m) => router.push(`/laboratorio/metodos/${m.id}`)}
        emptyTitle="Sin métodos"
        emptyDescription="Configure los métodos que aplica el laboratorio con sus fórmulas validadas."
      />
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent
          wide
          title="Nuevo método de ensayo"
          description="Luego defina los datos y fórmulas en un borrador, que debe aprobar otra persona."
        >
          <EntityForm
            schema={methodSchema}
            fields={METHOD_FIELDS}
            defaultValues={{ code: '', name: '', area: '', normReference: '', description: '' }}
            onCancel={() => setCreating(false)}
            onSubmit={async (v) => {
              try {
                const m = await api<TestMethod>('/test-methods', {
                  method: 'POST',
                  body: emptyToNull(v),
                });
                toast.success('Método creado');
                await qc.invalidateQueries({ queryKey: ['test-methods'] });
                router.push(`/laboratorio/metodos/${m.id}`);
              } catch (e) {
                toastError(e);
              }
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

function SampleTypes() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [editing, setEditing] = React.useState<SampleType | 'new' | null>(null);
  const { data = [] } = useQuery({
    queryKey: ['sample-types'],
    queryFn: () => api<SampleType[]>('/sample-types'),
  });
  const admin = can('laboratorio:administrar', 'global');
  async function save(v: Record<string, unknown>) {
    try {
      if (editing === 'new') await api('/sample-types', { method: 'POST', body: v });
      else
        await api(`/sample-types/${editing!.id}`, {
          method: 'PATCH',
          body: { ...v, version: editing!.version },
        });
      toast.success('Tipo de muestra guardado');
      setEditing(null);
      await qc.invalidateQueries({ queryKey: ['sample-types'] });
    } catch (e) {
      toastError(e);
    }
  }
  async function toggle(t: SampleType) {
    try {
      await api(`/sample-types/${t.id}`, {
        method: 'PATCH',
        body: { active: !t.active, version: t.version },
      });
      await qc.invalidateQueries({ queryKey: ['sample-types'] });
    } catch (e) {
      toastError(e);
    }
  }
  return (
    <>
      {admin && (
        <div className="mb-4 flex justify-end">
          <Button onClick={() => setEditing('new')}>
            <Plus /> Nuevo tipo de muestra
          </Button>
        </div>
      )}
      <div className="rounded-lg border border-border bg-surface p-4">
        <MiniTable
          rows={data}
          empty="Sin tipos de muestra configurados."
          cols={[
            ['Código', (t) => <span className="font-mono text-xs">{t.code}</span>],
            ['Nombre', (t) => t.name],
            ['Material', (t) => t.material],
            [
              'Requisitos',
              (t) => <span className="line-clamp-2 max-w-md">{t.requirements ?? '—'}</span>,
            ],
            [
              'Estado',
              (t) => (
                <Badge tone={t.active ? 'success' : 'neutral'}>
                  {t.active ? 'Activo' : 'Inactivo'}
                </Badge>
              ),
            ],
            [
              '',
              (t) =>
                admin && (
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setEditing(t)}>
                      Editar
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => toggle(t)}>
                      {t.active ? 'Desactivar' : 'Activar'}
                    </Button>
                  </div>
                ),
              'text-right',
            ],
          ]}
        />
      </div>
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent
          wide
          title={editing === 'new' ? 'Nuevo tipo de muestra' : 'Editar tipo de muestra'}
        >
          {editing && (
            <EntityForm
              schema={typeSchema}
              fields={TYPE_FIELDS}
              defaultValues={
                editing === 'new'
                  ? { code: '', name: '', material: '', description: '', requirements: '' }
                  : {
                      code: editing.code,
                      name: editing.name,
                      material: editing.material,
                      description: editing.description ?? '',
                      requirements: editing.requirements ?? '',
                    }
              }
              onCancel={() => setEditing(null)}
              onSubmit={(v) => save(emptyToNull(v))}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
