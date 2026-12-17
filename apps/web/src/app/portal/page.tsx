'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { PageHeader } from '@/components/layout/app-shell';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/misc';
import { ReportTable } from '@/features/portal/report-table';
import type { PortalSummary } from '@/features/portal/types';

function Kpi({ label, value, href }: { label: string; value: number; href: string }) {
  return (
    <Link
      href={href}
      className="rounded-lg border border-border bg-surface p-4 hover:border-secondary"
    >
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold text-primary">{value}</div>
    </Link>
  );
}

export default function PortalHome() {
  const { data: s } = useQuery({
    queryKey: ['portal', 'summary'],
    queryFn: () => api<PortalSummary>('/portal/summary'),
  });
  if (!s) return <Skeleton className="h-64" />;
  return (
    <>
      <PageHeader
        title={s.client.legalName}
        description="Bienvenido al portal de clientes de ATYLAB."
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi
          label="Cotizaciones por responder"
          value={s.quotationsPending}
          href="/portal/cotizaciones"
        />
        <Kpi label="Órdenes en curso" value={s.workOrdersActive} href="/portal/ordenes" />
        <Kpi label="Informes emitidos" value={s.reportsIssued} href="/portal/informes" />
        <Kpi label="Solicitudes abiertas" value={s.requestsOpen} href="/portal/solicitudes" />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Últimos informes emitidos</CardTitle>
        </CardHeader>
        <CardContent>
          <ReportTable rows={s.latestReports} empty="Aún no hay informes emitidos." />
        </CardContent>
      </Card>
    </>
  );
}
