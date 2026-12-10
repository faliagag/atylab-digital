'use client';
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { formatCLP, formatDateTime, formatDay, todayIso } from '@atylab/validation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/input';
import { EntityForm, emptyToNull, type FieldSpec } from '@/features/common/entity-form';
import { Facts, MiniTable } from '@/features/common/detail';
import { useList } from '@/features/common/use-list';
import { StatusPill } from './status';
import type { ServiceRow } from './types';

const schema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9.-]{1,29}$/, 'Mayúsculas, números, punto y guion (2–30)'),
  name: z.string().trim().min(3, 'Mínimo 3 caracteres').max(200),
  category: z.string().trim().min(2, 'Indique la categoría').max(80),
  unit: z.string().trim().min(1, 'Indique la unidad').max(30),
  methodReference: z.string().trim().max(200),
  estimatedDays: z
    .string()
    .refine((v) => v === '' || (/^\d+$/.test(v) && Number(v) <= 365), 'Entre 0 y 365'),
  description: z.string().trim().max(2000),
  requirements: z.string().trim().max(2000),
  commercialConditions: z.string().trim().max(2000),
  initialPrice: z.string().refine((v) => v === '' || /^\d+$/.test(v), 'Monto entero en CLP'),
});
type V = z.input<typeof schema>;
const FIELDS: FieldSpec<V>[] = [
  { name: 'code', label: 'Código', placeholder: 'ENS-HOR-001' },
  { name: 'name', label: 'Nombre del servicio' },
  { name: 'category', label: 'Categoría', placeholder: 'Hormigón, Suelos, Asfalto…' },
  { name: 'unit', label: 'Unidad de cobro', placeholder: 'muestra, ensayo, día…' },
  {
    name: 'methodReference',
    label: 'Norma o método de referencia',
    hint: 'Tal como lo informa el laboratorio; no se infiere automáticamente.',
  },
  { name: 'estimatedDays', label: 'Plazo estimado (días)' },
  { name: 'description', label: 'Descripción', type: 'textarea', full: true },
  { name: 'requirements', label: 'Requisitos de la muestra', type: 'textarea' },
  { name: 'commercialConditions', label: 'Condiciones comerciales', type: 'textarea' },
];

function toBody(v: z.output<typeof schema>, includePrice: boolean) {
  const { initialPrice, estimatedDays, ...rest } = emptyToNull(v);
  return {
    ...rest,
    estimatedDays: estimatedDays ? Number(estimatedDays) : null,
    ...(includePrice && initialPrice ? { initialPrice: Number(initialPrice) } : {}),
  };
}

export function ServiceCatalog() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [creating, setCreating] = React.useState(false);
  const [detail, setDetail] = React.useState<string | null>(null);
  const list = useList<ServiceRow>('services', '/service-catalog', {
    sort: [{ id: 'code', desc: false }],
  });
  const cols: ColumnDef<ServiceRow, unknown>[] = [
    {
      accessorKey: 'code',
      header: 'Código',
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.code}</span>,
    },
    {
      accessorKey: 'name',
      header: 'Servicio',
      cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
    },
    { accessorKey: 'category', header: 'Categoría' },
    { id: 'unidad', header: 'Unidad', enableSorting: false, cell: ({ row }) => row.original.unit },
    {
      id: 'precio',
      header: 'Precio neto vigente',
      enableSorting: false,
      cell: ({ row }) =>
        row.original.currentPrice ? (
          formatCLP(row.original.currentPrice)
        ) : (
          <span className="text-warning">Sin precio</span>
        ),
    },
    {
      id: 'estado',
      header: 'Estado',
      enableSorting: false,
      cell: ({ row }) => <StatusPill status={row.original.status} />,
    },
  ];
  const canPrice = can('comercial:aprobar', 'global');
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <Input
          className="max-w-md"
          placeholder="Buscar por código o nombre"
          value={list.q}
          onChange={(e) => list.setQ(e.target.value)}
          aria-label="Buscar servicios"
        />
        <div className="flex-1" />
        {can('comercial:crear') && (
          <Button onClick={() => setCreating(true)}>
            <Plus /> Nuevo servicio
          </Button>
        )}
      </div>
      <DataTable
        columns={cols}
        {...list.table}
        onRowClick={(s) => setDetail(s.id)}
        emptyTitle="Catálogo vacío"
        emptyDescription="Cargue los servicios y tarifas vigentes de ATYLAB."
      />
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent wide title="Nuevo servicio">
          <EntityForm
            schema={schema}
            fields={
              canPrice
                ? [
                    ...FIELDS,
                    {
                      name: 'initialPrice',
                      label: 'Precio neto inicial (CLP)',
                      hint: 'Vigente desde hoy.',
                    },
                  ]
                : FIELDS
            }
            defaultValues={{
              code: '',
              name: '',
              category: '',
              unit: '',
              methodReference: '',
              estimatedDays: '',
              description: '',
              requirements: '',
              commercialConditions: '',
              initialPrice: '',
            }}
            onCancel={() => setCreating(false)}
            onSubmit={async (v) => {
              try {
                await api('/service-catalog', { method: 'POST', body: toBody(v, canPrice) });
                toast.success('Servicio creado');
                setCreating(false);
                await qc.invalidateQueries({ queryKey: ['services'] });
              } catch (e) {
                toastError(e);
              }
            }}
          />
        </DialogContent>
      </Dialog>
      {detail && <ServiceDetail id={detail} onClose={() => setDetail(null)} />}
    </>
  );
}

function ServiceDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [editing, setEditing] = React.useState(false);
  const [price, setPrice] = React.useState('');
  const [from, setFrom] = React.useState(todayIso());
  const [busy, setBusy] = React.useState(false);
  const { data: s } = useQuery({
    queryKey: ['services', id],
    queryFn: () =>
      api<ServiceRow & { requirements: string | null; commercialConditions: string | null }>(
        `/service-catalog/${id}`,
      ),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['services'] });
  async function patch(body: object, ok: string) {
    try {
      await api(`/service-catalog/${id}`, {
        method: 'PATCH',
        body: { ...body, version: s!.version },
      });
      toast.success(ok);
      setEditing(false);
      await refresh();
    } catch (e) {
      toastError(e);
    }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide title={s ? `${s.code} · ${s.name}` : 'Servicio'}>
        {!s ? null : editing ? (
          <EntityForm
            schema={schema}
            fields={FIELDS}
            defaultValues={{
              code: s.code,
              name: s.name,
              category: s.category,
              unit: s.unit,
              methodReference: s.methodReference ?? '',
              estimatedDays: s.estimatedDays?.toString() ?? '',
              description: s.description ?? '',
              requirements: s.requirements ?? '',
              commercialConditions: s.commercialConditions ?? '',
              initialPrice: '',
            }}
            onCancel={() => setEditing(false)}
            onSubmit={(v) => patch(toBody(v, false), 'Servicio actualizado')}
          />
        ) : (
          <div className="space-y-5">
            <Facts
              items={[
                ['Categoría', s.category],
                ['Unidad', s.unit],
                ['Precio vigente', s.currentPrice ? formatCLP(s.currentPrice) : 'Sin precio'],
                ['Norma / método', s.methodReference],
                ['Plazo estimado', s.estimatedDays != null ? `${s.estimatedDays} días` : null],
                ['Estado', <StatusPill key="s" status={s.status} />],
                ['Descripción', s.description],
                ['Requisitos', s.requirements],
                ['Condiciones', s.commercialConditions],
              ]}
            />
            <div>
              <h4 className="mb-1 text-sm font-semibold text-primary">Historial de precios</h4>
              <MiniTable
                rows={s.prices ?? []}
                empty="Sin precios registrados."
                cols={[
                  ['Vigente desde', (p) => formatDay(p.validFrom)],
                  ['Precio neto', (p) => formatCLP(p.price), 'text-right'],
                  ['Registrado', (p) => formatDateTime(p.createdAt)],
                ]}
              />
              {can('comercial:aprobar', 'global') && (
                <div className="mt-3 grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
                  <Field label="Nuevo precio neto (CLP)" htmlFor="np">
                    <Input
                      id="np"
                      inputMode="numeric"
                      value={price}
                      onChange={(e) => setPrice(e.target.value.replace(/\D/g, ''))}
                    />
                  </Field>
                  <Field label="Vigente desde" htmlFor="nf">
                    <Input
                      id="nf"
                      type="date"
                      value={from}
                      onChange={(e) => setFrom(e.target.value)}
                    />
                  </Field>
                  <Button
                    disabled={!price || !from}
                    loading={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await api(`/service-catalog/${id}/prices`, {
                          method: 'POST',
                          body: { price: Number(price), validFrom: from },
                        });
                        toast.success('Precio registrado');
                        setPrice('');
                        await refresh();
                      } catch (e) {
                        toastError(e);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Registrar precio
                  </Button>
                </div>
              )}
              <p className="mt-2 text-xs text-muted">
                Los precios anteriores no se modifican: cada cambio queda como un nuevo registro con
                su fecha de vigencia.
              </p>
            </div>
            {can('comercial:editar') && (
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() =>
                    patch(
                      { status: s.status === 'ACTIVO' ? 'INACTIVO' : 'ACTIVO' },
                      s.status === 'ACTIVO' ? 'Servicio desactivado' : 'Servicio reactivado',
                    )
                  }
                >
                  {s.status === 'ACTIVO' ? 'Desactivar' : 'Reactivar'}
                </Button>
                <Button onClick={() => setEditing(true)}>Editar</Button>
              </DialogFooter>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
