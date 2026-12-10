'use client';
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Eye, Landmark, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { formatRut, isValidRut } from '@atylab/validation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { EntityForm, emptyToNull, type FieldSpec } from '@/features/common/entity-form';
import { Facts } from '@/features/common/detail';
import { useList } from '@/features/common/use-list';
import { StatusPill } from '@/features/commercial/status';

interface Supplier {
  id: string;
  rut: string;
  legalName: string;
  tradeName: string | null;
  services: string | null;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  address: string | null;
  notes: string | null;
  status: 'ACTIVO' | 'INACTIVO';
  version: number;
  hasBankData: boolean;
}

const optEmail = z
  .string()
  .trim()
  .refine((v) => v === '' || z.email().safeParse(v).success, 'Correo inválido');
const optPhone = z
  .string()
  .trim()
  .refine((v) => v === '' || /^[+\d\s()-]{6,30}$/.test(v), 'Teléfono inválido');
const schema = z.object({
  rut: z.string().trim().refine(isValidRut, 'RUT inválido'),
  legalName: z.string().trim().min(2, 'Indique la razón social').max(200),
  tradeName: z.string().trim().max(200),
  services: z.string().trim().max(1000),
  contactName: z.string().trim().max(160),
  contactEmail: optEmail,
  contactPhone: optPhone,
  address: z.string().trim().max(200),
  notes: z.string().trim().max(2000),
});
type V = z.input<typeof schema>;
const FIELDS: FieldSpec<V>[] = [
  { name: 'legalName', label: 'Razón social' },
  { name: 'rut', label: 'RUT' },
  { name: 'tradeName', label: 'Nombre de fantasía' },
  {
    name: 'services',
    label: 'Servicios que provee',
    placeholder: 'Calibración, mantenimiento, insumos…',
  },
  { name: 'contactName', label: 'Contacto' },
  { name: 'contactEmail', label: 'Correo de contacto', type: 'email' },
  { name: 'contactPhone', label: 'Teléfono' },
  { name: 'address', label: 'Dirección' },
  { name: 'notes', label: 'Observaciones', type: 'textarea', full: true },
];

const bankSchema = z.object({
  bank: z.string().trim().min(2, 'Indique el banco').max(80),
  accountType: z.enum(['CORRIENTE', 'VISTA', 'AHORRO']),
  accountNumber: z
    .string()
    .trim()
    .regex(/^[0-9-]{4,30}$/, 'Número de cuenta inválido'),
  holderName: z.string().trim().min(2, 'Indique el titular').max(200),
  holderRut: z.string().trim().refine(isValidRut, 'RUT inválido'),
  paymentEmail: optEmail,
});
const BANK_FIELDS: FieldSpec<z.input<typeof bankSchema>>[] = [
  { name: 'bank', label: 'Banco' },
  {
    name: 'accountType',
    label: 'Tipo de cuenta',
    type: 'select',
    options: [
      { value: 'CORRIENTE', label: 'Corriente' },
      { value: 'VISTA', label: 'Vista / RUT' },
      { value: 'AHORRO', label: 'Ahorro' },
    ],
  },
  { name: 'accountNumber', label: 'Número de cuenta' },
  { name: 'holderName', label: 'Titular' },
  { name: 'holderRut', label: 'RUT del titular' },
  { name: 'paymentEmail', label: 'Correo para comprobantes', type: 'email' },
];

export default function AdministrationPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [creating, setCreating] = React.useState(false);
  const [detail, setDetail] = React.useState<Supplier | null>(null);
  const list = useList<Supplier>('suppliers', '/suppliers', {
    sort: [{ id: 'legalName', desc: false }],
  });
  const cols: ColumnDef<Supplier, unknown>[] = [
    {
      accessorKey: 'legalName',
      header: 'Proveedor',
      cell: ({ row }) => <span className="font-medium">{row.original.legalName}</span>,
    },
    { accessorKey: 'rut', header: 'RUT', cell: ({ row }) => formatRut(row.original.rut) },
    {
      id: 'servicios',
      header: 'Servicios',
      enableSorting: false,
      cell: ({ row }) => (
        <span className="line-clamp-1 max-w-xs">{row.original.services ?? '—'}</span>
      ),
    },
    {
      id: 'contacto',
      header: 'Contacto',
      enableSorting: false,
      cell: ({ row }) => row.original.contactName ?? '—',
    },
    {
      id: 'banco',
      header: 'Datos bancarios',
      enableSorting: false,
      cell: ({ row }) =>
        row.original.hasBankData ? (
          <Badge tone="success">Registrados</Badge>
        ) : (
          <span className="text-xs text-muted">No</span>
        ),
    },
    {
      id: 'estado',
      header: 'Estado',
      enableSorting: false,
      cell: ({ row }) => <StatusPill status={row.original.status} />,
    },
  ];
  return (
    <RequirePermission code="administracion:ver">
      <PageHeader
        title="Administración"
        description="Proveedores de ATYLAB (calibración, mantenimiento, insumos y servicios)."
        actions={
          can('administracion:crear') && (
            <Button onClick={() => setCreating(true)}>
              <Plus /> Nuevo proveedor
            </Button>
          )
        }
      />
      <Input
        className="mb-4 max-w-md"
        placeholder="Buscar por razón social o RUT"
        value={list.q}
        onChange={(e) => list.setQ(e.target.value)}
        aria-label="Buscar proveedores"
      />
      <DataTable
        columns={cols}
        {...list.table}
        onRowClick={setDetail}
        emptyTitle="Sin proveedores"
        emptyDescription="Registre los proveedores con «Nuevo proveedor»."
      />
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent wide title="Nuevo proveedor">
          <EntityForm
            schema={schema}
            fields={FIELDS}
            defaultValues={Object.fromEntries(FIELDS.map((f) => [f.name, ''])) as V}
            onCancel={() => setCreating(false)}
            onSubmit={async (v) => {
              try {
                await api('/suppliers', { method: 'POST', body: emptyToNull(v) });
                toast.success('Proveedor creado');
                setCreating(false);
                await qc.invalidateQueries({ queryKey: ['suppliers'] });
              } catch (e) {
                toastError(e);
              }
            }}
          />
        </DialogContent>
      </Dialog>
      {detail && <SupplierDetail supplier={detail} onClose={() => setDetail(null)} />}
    </RequirePermission>
  );
}

function SupplierDetail({ supplier: s, onClose }: { supplier: Supplier; onClose: () => void }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [mode, setMode] = React.useState<'view' | 'edit' | 'bank'>('view');
  const [showBank, setShowBank] = React.useState(false);
  const isAdmin = can('administracion:administrar', 'global');
  const bank = useQuery({
    queryKey: ['suppliers', s.id, 'bank'],
    queryFn: () => api<z.output<typeof bankSchema> | null>(`/suppliers/${s.id}/bank-data`),
    enabled: showBank && isAdmin,
  });
  const done = async (msg: string) => {
    toast.success(msg);
    await qc.invalidateQueries({ queryKey: ['suppliers'] });
    onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide title={s.legalName} description={`RUT ${formatRut(s.rut)}`}>
        {mode === 'edit' ? (
          <EntityForm
            schema={schema}
            fields={FIELDS}
            defaultValues={
              Object.fromEntries(
                FIELDS.map((f) => [f.name, (s[f.name as keyof Supplier] as string | null) ?? '']),
              ) as V
            }
            onCancel={() => setMode('view')}
            onSubmit={async (v) => {
              try {
                await api(`/suppliers/${s.id}`, {
                  method: 'PATCH',
                  body: { ...emptyToNull(v), version: s.version },
                });
                await done('Proveedor actualizado');
              } catch (e) {
                toastError(e);
              }
            }}
          />
        ) : mode === 'bank' ? (
          <EntityForm
            schema={bankSchema}
            fields={BANK_FIELDS}
            submitLabel="Guardar cifrado"
            defaultValues={{
              bank: '',
              accountType: 'CORRIENTE',
              accountNumber: '',
              holderName: s.legalName,
              holderRut: s.rut,
              paymentEmail: '',
            }}
            onCancel={() => setMode('view')}
            onSubmit={async (v) => {
              try {
                await api(`/suppliers/${s.id}/bank-data`, { method: 'PUT', body: emptyToNull(v) });
                await done('Datos bancarios guardados (cifrados)');
              } catch (e) {
                toastError(e);
              }
            }}
          />
        ) : (
          <>
            <Facts
              items={[
                ['Estado', <StatusPill key="s" status={s.status} />],
                ['Nombre de fantasía', s.tradeName],
                ['Servicios', s.services],
                ['Contacto', s.contactName],
                ['Correo', s.contactEmail],
                ['Teléfono', s.contactPhone],
                ['Dirección', s.address],
                ['Observaciones', s.notes],
              ]}
            />
            {isAdmin && (
              <div className="mt-5 rounded-md border border-border p-3">
                <div className="flex items-center justify-between">
                  <p className="flex items-center gap-2 text-sm font-medium">
                    <Landmark className="size-4" /> Datos bancarios
                  </p>
                  {s.hasBankData && !showBank && (
                    <Button size="sm" variant="outline" onClick={() => setShowBank(true)}>
                      <Eye /> Ver (queda registrado)
                    </Button>
                  )}
                </div>
                {!s.hasBankData && <p className="mt-1 text-sm text-muted">No registrados.</p>}
                {showBank && bank.data && (
                  <Facts
                    items={[
                      ['Banco', bank.data.bank],
                      ['Tipo', bank.data.accountType],
                      ['Cuenta', bank.data.accountNumber],
                      ['Titular', bank.data.holderName],
                      ['RUT titular', formatRut(bank.data.holderRut)],
                      ['Correo', bank.data.paymentEmail],
                    ]}
                  />
                )}
              </div>
            )}
            <DialogFooter>
              {isAdmin && (
                <Button variant="outline" onClick={() => setMode('bank')}>
                  {s.hasBankData ? 'Reemplazar datos bancarios' : 'Registrar datos bancarios'}
                </Button>
              )}
              {can('administracion:editar') && (
                <>
                  <Button
                    variant="outline"
                    onClick={async () => {
                      try {
                        await api(`/suppliers/${s.id}`, {
                          method: 'PATCH',
                          body: {
                            status: s.status === 'ACTIVO' ? 'INACTIVO' : 'ACTIVO',
                            version: s.version,
                          },
                        });
                        await done(
                          s.status === 'ACTIVO' ? 'Proveedor desactivado' : 'Proveedor reactivado',
                        );
                      } catch (e) {
                        toastError(e);
                      }
                    }}
                  >
                    {s.status === 'ACTIVO' ? 'Desactivar' : 'Reactivar'}
                  </Button>
                  <Button onClick={() => setMode('edit')}>Editar</Button>
                </>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
