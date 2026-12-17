'use client';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { formatDateTime, formatDay, formatDecimal } from '@atylab/validation';
import { api } from '@/lib/api';
import { PageHeader } from '@/components/layout/app-shell';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/misc';
import { BackLink, Facts, MiniTable } from '@/features/common/detail';
import { StatusPill } from '@/features/commercial/status';
import { ReportTable } from '@/features/portal/report-table';
import type { PortalWorkOrderDetail } from '@/features/portal/types';

export default function PortalOrder() {
  const { id } = useParams<{ id: string }>();
  const { data: wo } = useQuery({
    queryKey: ['portal-orders', id],
    queryFn: () => api<PortalWorkOrderDetail>(`/portal/work-orders/${id}`),
  });
  if (!wo) return <Skeleton className="h-64" />;
  return (
    <>
      <BackLink href="/portal/ordenes">Órdenes de trabajo</BackLink>
      <PageHeader title={wo.folio} description={wo.project?.name ?? wo.description ?? undefined} />
      <div className="grid gap-4">
        <Card>
          <CardContent className="pt-5">
            <Facts
              items={[
                ['Estado', <StatusPill key="s" status={wo.status} />],
                [
                  'Obra',
                  wo.project &&
                    [wo.project.name, wo.project.address, wo.project.commune]
                      .filter(Boolean)
                      .join(', '),
                ],
                ['Inicio planificado', formatDay(wo.plannedStart)],
                ['Término planificado', formatDay(wo.plannedEnd)],
                ['Inicio', wo.startedAt && formatDateTime(wo.startedAt)],
                ['Término', wo.finishedAt && formatDateTime(wo.finishedAt)],
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Servicios</CardTitle>
          </CardHeader>
          <CardContent>
            <MiniTable
              rows={wo.items}
              empty="Sin servicios."
              cols={[
                ['Servicio', (i) => i.description],
                ['Cantidad', (i) => `${formatDecimal(i.quantity)} ${i.unit}`],
                ['Estado', (i) => <StatusPill status={i.status} />],
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Muestras y ensayos</CardTitle>
          </CardHeader>
          <CardContent>
            <MiniTable
              rows={wo.samples}
              empty="Aún no se reciben muestras."
              cols={[
                ['Muestra', (s) => <span className="font-mono text-xs">{s.code}</span>],
                ['Descripción', (s) => s.description],
                ['Su referencia', (s) => s.clientReference ?? '—'],
                ['Recepción', (s) => formatDay(s.receivedAt)],
                ['Estado', (s) => <StatusPill status={s.status} />],
                [
                  'Ensayos',
                  (s) => (
                    <ul className="grid gap-0.5 text-xs">
                      {s.testRuns.map((t) => (
                        <li key={t.code} className="flex items-center gap-1">
                          <StatusPill status={t.progress} /> {t.method}
                        </li>
                      ))}
                    </ul>
                  ),
                ],
              ]}
            />
            <p className="mt-2 text-xs text-muted">
              Los resultados se informan sólo en el informe de ensayo emitido.
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Informes</CardTitle>
          </CardHeader>
          <CardContent>
            <ReportTable rows={wo.reports} empty="Aún no hay informes emitidos para esta orden." />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
