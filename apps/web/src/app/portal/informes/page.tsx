'use client';
import * as React from 'react';
import { PageHeader } from '@/components/layout/app-shell';
import { Card, CardContent } from '@/components/ui/card';
import { Input, NativeSelect } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { useList } from '@/features/common/use-list';
import { ReportTable } from '@/features/portal/report-table';
import type { PortalReport } from '@/features/portal/types';

export default function PortalReports() {
  const [status, setStatus] = React.useState('');
  const list = useList<PortalReport>('portal-reports', '/portal/reports', { filters: { status } });
  const { data, loading, page, total, onPageChange } = list.table;
  const pages = Math.max(1, Math.ceil((total ?? 0) / 20));
  return (
    <>
      <PageHeader
        title="Informes de ensayo"
        description="Descargue el PDF oficial vigente. Si el informe fue firmado electrónicamente, se entrega la versión firmada."
      />
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_200px]">
        <Input
          placeholder="Buscar por informe, título u orden"
          value={list.q}
          onChange={(e) => list.setQ(e.target.value)}
          aria-label="Buscar informes"
        />
        <NativeSelect
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Estado"
        >
          <option value="">Todos</option>
          <option value="EMITIDO">Emitidos</option>
          <option value="REEMPLAZADO">Reemplazados</option>
          <option value="ANULADO">Anulados</option>
        </NativeSelect>
      </div>
      <Card>
        <CardContent className="pt-5">
          {loading ? (
            <Skeleton className="h-32" />
          ) : (
            <ReportTable rows={data} empty="Sin informes." />
          )}
          {pages > 1 && (
            <div className="mt-3 flex items-center justify-end gap-2 text-sm">
              <button
                disabled={page <= 1}
                onClick={() => onPageChange(page - 1)}
                className="text-secondary disabled:text-muted"
              >
                Anterior
              </button>
              <span>
                Página {page} de {pages}
              </span>
              <button
                disabled={page >= pages}
                onClick={() => onPageChange(page + 1)}
                className="text-secondary disabled:text-muted"
              >
                Siguiente
              </button>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}
