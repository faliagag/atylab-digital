'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { formatCLP, formatDateTime, formatDay } from '@atylab/validation';
import { useAuth } from '@/lib/auth';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Input, NativeSelect } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useList } from '@/features/common/use-list';
import { ServiceCatalog } from '@/features/commercial/service-catalog';
import { StatusPill, STATUS_LABEL } from '@/features/commercial/status';
import type { Quotation } from '@/features/commercial/types';

const STATUSES = ['BORRADOR', 'ENVIADA', 'APROBADA', 'RECHAZADA', 'CONVERTIDA', 'ANULADA'];

export default function CommercialPage() {
  const { can } = useAuth();
  return (
    <RequirePermission code="comercial:ver">
      <PageHeader
        title="Comercial"
        description="Cotizaciones a clientes y catálogo de servicios con tarifas vigentes."
        actions={
          can('comercial:crear') && (
            <Button asChild>
              <Link href="/comercial/cotizaciones/nueva">
                <Plus /> Nueva cotización
              </Link>
            </Button>
          )
        }
      />
      <Tabs defaultValue="cotizaciones">
        <TabsList className="mb-4">
          <TabsTrigger value="cotizaciones">Cotizaciones</TabsTrigger>
          <TabsTrigger value="catalogo">Catálogo de servicios</TabsTrigger>
        </TabsList>
        <TabsContent value="cotizaciones">
          <Quotations />
        </TabsContent>
        <TabsContent value="catalogo">
          <ServiceCatalog />
        </TabsContent>
      </Tabs>
    </RequirePermission>
  );
}

function Quotations() {
  const router = useRouter();
  const [status, setStatus] = React.useState('');
  const list = useList<Quotation>('quotations', '/quotations', {
    sort: [{ id: 'createdAt', desc: true }],
    filters: { status },
  });
  const cols: ColumnDef<Quotation, unknown>[] = [
    {
      accessorKey: 'folio',
      header: 'Folio',
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.folio}</span>,
    },
    {
      id: 'cliente',
      header: 'Cliente',
      enableSorting: false,
      cell: ({ row }) => <span className="font-medium">{row.original.client.legalName}</span>,
    },
    {
      id: 'obra',
      header: 'Obra',
      enableSorting: false,
      cell: ({ row }) => row.original.project?.name ?? '—',
    },
    {
      accessorKey: 'createdAt',
      header: 'Fecha',
      cell: ({ row }) => formatDateTime(row.original.createdAt),
    },
    {
      accessorKey: 'validUntil',
      header: 'Válida hasta',
      cell: ({ row }) => formatDay(row.original.validUntil),
    },
    {
      id: 'version',
      header: 'Versión',
      enableSorting: false,
      cell: ({ row }) => `v${row.original.currentVersion}`,
    },
    {
      id: 'total',
      header: 'Total',
      enableSorting: false,
      cell: ({ row }) => (row.original.total ? formatCLP(row.original.total) : '—'),
    },
    {
      accessorKey: 'status',
      header: 'Estado',
      cell: ({ row }) => <StatusPill status={row.original.status} />,
    },
  ];
  return (
    <>
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_220px]">
        <Input
          placeholder="Buscar por folio o cliente"
          value={list.q}
          onChange={(e) => list.setQ(e.target.value)}
          aria-label="Buscar cotizaciones"
        />
        <NativeSelect
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Filtrar por estado"
        >
          <option value="">Todos los estados</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL(s)}
            </option>
          ))}
        </NativeSelect>
      </div>
      <DataTable
        columns={cols}
        {...list.table}
        onRowClick={(q) => router.push(`/comercial/cotizaciones/${q.id}`)}
        emptyTitle="Sin cotizaciones"
        emptyDescription="Cree una cotización con «Nueva cotización»."
      />
    </>
  );
}
