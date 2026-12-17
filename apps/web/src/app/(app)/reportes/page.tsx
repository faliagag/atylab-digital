'use client';
import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { formatCLP, formatDay } from '@atylab/validation';
import { api, downloadFile } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, NativeSelect } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { MiniTable } from '@/features/common/detail';
import { STATUS_LABEL } from '@/features/commercial/status';
import { Kpi, MonthlyBars, fmt } from '@/features/analytics/charts';
import type { Commercial, Finance, Operations, Quality } from '@/features/analytics/types';
import { NC_SOURCE } from '@/features/quality/common';

const todayIso = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());
function preset(kind: string): { from: string; to: string } {
  const to = todayIso();
  const y = Number(to.slice(0, 4));
  if (kind === 'anio') return { from: `${y}-01-01`, to };
  if (kind === 'anio_anterior') return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
  const months = kind === '6m' ? 5 : 11;
  const d = new Date(`${to.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - months);
  return { from: d.toISOString().slice(0, 10), to };
}
const days = (v: number | null) =>
  v === null ? '—' : `${new Intl.NumberFormat('es-CL').format(v)} días`;
const pct = (v: number | null) =>
  v === null ? '—' : `${new Intl.NumberFormat('es-CL').format(v)} %`;

function useData<T>(path: string, period: { from: string; to: string }, enabled = true) {
  return useQuery({
    queryKey: ['analytics', path, period],
    queryFn: () => api<T>(`/analytics/${path}`, { query: period }),
    enabled,
  });
}

export default function ReportsPage() {
  const { can } = useAuth();
  const [kind, setKind] = React.useState('12m');
  const [period, setPeriod] = React.useState(preset('12m'));
  const [tab, setTab] = React.useState('operacion');
  const choose = (k: string) => {
    setKind(k);
    if (k !== 'custom') setPeriod(preset(k));
  };
  return (
    <RequirePermission code="reportes:ver">
      <PageHeader
        title="Reportes e indicadores"
        description="Indicadores calculados con los registros de la plataforma. No incluyen metas: las define la dirección."
        actions={
          can('reportes:exportar') && (
            <Button
              variant="outline"
              onClick={() =>
                downloadFile(`/analytics/${tab}/export?from=${period.from}&to=${period.to}`).catch(
                  toastError,
                )
              }
            >
              <Download /> Exportar CSV
            </Button>
          )
        }
      />
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <NativeSelect
          className="w-52"
          value={kind}
          onChange={(e) => choose(e.target.value)}
          aria-label="Período"
        >
          <option value="12m">Últimos 12 meses</option>
          <option value="6m">Últimos 6 meses</option>
          <option value="anio">Año en curso</option>
          <option value="anio_anterior">Año anterior</option>
          <option value="custom">Personalizado</option>
        </NativeSelect>
        {kind === 'custom' && (
          <>
            <Input
              className="w-40"
              type="date"
              aria-label="Desde"
              value={period.from}
              onChange={(e) => setPeriod((p) => ({ ...p, from: e.target.value }))}
            />
            <Input
              className="w-40"
              type="date"
              aria-label="Hasta"
              value={period.to}
              onChange={(e) => setPeriod((p) => ({ ...p, to: e.target.value }))}
            />
          </>
        )}
        <span className="pb-2 text-xs text-muted">
          {formatDay(period.from)} a {formatDay(period.to)}
        </span>
      </div>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4">
          <TabsTrigger value="operacion">Operación</TabsTrigger>
          <TabsTrigger value="comercial">Comercial</TabsTrigger>
          <TabsTrigger value="finanzas">Finanzas</TabsTrigger>
          <TabsTrigger value="calidad">Calidad</TabsTrigger>
        </TabsList>
        <TabsContent value="operacion">
          <OperationsTab period={period} enabled={tab === 'operacion'} />
        </TabsContent>
        <TabsContent value="comercial">
          <CommercialTab period={period} enabled={tab === 'comercial'} />
        </TabsContent>
        <TabsContent value="finanzas">
          <FinanceTab period={period} enabled={tab === 'finanzas'} />
        </TabsContent>
        <TabsContent value="calidad">
          <QualityTab period={period} enabled={tab === 'calidad'} />
        </TabsContent>
      </Tabs>
    </RequirePermission>
  );
}

type TabProps = { period: { from: string; to: string }; enabled: boolean };

function OperationsTab({ period, enabled }: TabProps) {
  const { data: d } = useData<Operations>('operations', period, enabled);
  if (!d) return <Skeleton className="h-64" />;
  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Kpi label="Muestras recibidas" value={fmt(d.totals.samples, 'count')} />
        <Kpi label="Ensayos aprobados" value={fmt(d.totals.testsApproved, 'count')} />
        <Kpi label="Informes emitidos" value={fmt(d.totals.reportsIssued, 'count')} />
        <Kpi
          label="Plazo de entrega (mediana)"
          value={days(d.turnaround.medianDays)}
          hint={`Recepción → emisión, ${d.turnaround.reports} informes`}
        />
        <Kpi
          label="Plazo de entrega (percentil 90)"
          value={days(d.turnaround.p90Days)}
          hint={`Promedio ${days(d.turnaround.averageDays)}`}
        />
      </div>
      <MonthlyBars
        title="Producción mensual"
        data={d.monthly}
        series={[
          { key: 'samples', label: 'Muestras recibidas' },
          { key: 'testsApproved', label: 'Ensayos aprobados' },
          { key: 'reportsIssued', label: 'Informes emitidos' },
        ]}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Carga actual de ensayos</CardTitle>
          </CardHeader>
          <CardContent>
            <MiniTable
              rows={Object.entries(d.backlog)}
              empty="Sin ensayos en curso."
              cols={[
                ['Estado', ([s]) => STATUS_LABEL(s)],
                ['Ensayos', ([, n]) => fmt(n, 'count'), 'text-right'],
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Métodos más ejecutados</CardTitle>
          </CardHeader>
          <CardContent>
            <MiniTable
              rows={d.topMethods}
              empty="Sin ensayos aprobados en el período."
              cols={[
                ['Método', (m) => `${m.code} · ${m.name}`],
                ['Ensayos aprobados', (m) => fmt(m.tests, 'count'), 'text-right'],
              ]}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function CommercialTab({ period, enabled }: TabProps) {
  const { data: d } = useData<Commercial>('commercial', period, enabled);
  if (!d) return <Skeleton className="h-64" />;
  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Kpi label="Cotizaciones enviadas" value={fmt(d.quotations.sent, 'count')} />
        <Kpi label="Aprobadas" value={fmt(d.quotations.approved, 'count')} />
        <Kpi label="Rechazadas" value={fmt(d.quotations.rejected, 'count')} />
        <Kpi
          label="Tasa de aprobación"
          value={pct(d.quotations.winRate)}
          hint="Aprobadas sobre decididas en el período"
        />
        <Kpi
          label="Monto aprobado"
          value={formatCLP(d.quotations.approvedAmount)}
          hint="Total con IVA"
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <MonthlyBars
          title="Cotizaciones enviadas por mes"
          data={d.monthly}
          series={[{ key: 'quotationsSent', label: 'Enviadas' }]}
        />
        <MonthlyBars
          title="Monto aprobado por mes"
          data={d.monthly}
          format="clp"
          series={[{ key: 'approvedAmount', label: 'Monto aprobado' }]}
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Clientes con mayor facturación</CardTitle>
          </CardHeader>
          <CardContent>
            <MiniTable
              rows={d.topClients}
              empty="Sin documentos emitidos en el período."
              rowHref={(c) => `/clientes/${c.id}`}
              cols={[
                ['Cliente', (c) => c.legalName],
                ['Documentos', (c) => c.documents, 'text-right'],
                ['Facturado', (c) => formatCLP(c.invoiced), 'text-right'],
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Solicitudes del portal</CardTitle>
          </CardHeader>
          <CardContent>
            <MiniTable
              rows={Object.entries(d.requests)}
              empty="Sin solicitudes en el período."
              cols={[
                ['Estado', ([s]) => STATUS_LABEL(s)],
                ['Solicitudes', ([, n]) => n, 'text-right'],
              ]}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

const BUCKETS: [string, string][] = [
  ['vigente', 'Por vencer'],
  ['d1_30', '1 a 30 días'],
  ['d31_60', '31 a 60 días'],
  ['d61_90', '61 a 90 días'],
  ['d90_mas', 'Más de 90 días'],
  ['total', 'Total por cobrar'],
];

function FinanceTab({ period, enabled }: TabProps) {
  const { data: d } = useData<Finance>('finance', period, enabled);
  if (!d) return <Skeleton className="h-64" />;
  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi
          label="Facturado"
          value={formatCLP(d.totals.invoiced)}
          hint="Documentos emitidos, con IVA"
        />
        <Kpi label="Recaudado" value={formatCLP(d.totals.collected)} hint="Pagos registrados" />
        <Kpi
          label="Por cobrar hoy"
          value={formatCLP(d.receivables.buckets.total ?? 0)}
          hint={`Al ${formatDay(d.receivables.asOf)}`}
        />
      </div>
      <MonthlyBars
        title="Facturado y recaudado por mes"
        data={d.monthly}
        format="clp"
        series={[
          { key: 'invoiced', label: 'Facturado' },
          { key: 'collected', label: 'Recaudado' },
        ]}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Antigüedad de la deuda</CardTitle>
          </CardHeader>
          <CardContent>
            <MiniTable
              rows={BUCKETS}
              empty="—"
              cols={[
                ['Tramo', ([, l]) => l],
                ['Saldo', ([k]) => formatCLP(d.receivables.buckets[k] ?? 0), 'text-right'],
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Mayores saldos por cobrar</CardTitle>
          </CardHeader>
          <CardContent>
            <MiniTable
              rows={d.receivables.topDebtors}
              empty="No hay saldos pendientes."
              rowHref={(c) => `/clientes/${c.clientId}`}
              cols={[
                ['Cliente', (c) => c.legalName],
                ['Documentos', (c) => c.documents, 'text-right'],
                ['Saldo', (c) => formatCLP(c.balance), 'text-right'],
              ]}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function QualityTab({ period, enabled }: TabProps) {
  const { data: d } = useData<Quality>('quality', period, enabled);
  if (!d) return <Skeleton className="h-64" />;
  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Kpi label="No conformidades detectadas" value={fmt(d.totals.ncOpened, 'count')} />
        <Kpi label="No conformidades cerradas" value={fmt(d.totals.ncClosed, 'count')} />
        <Kpi
          label="Acciones implementadas a tiempo"
          value={pct(d.correctiveActions.onTimePct)}
          hint={`${d.correctiveActions.verified} verificadas en el período`}
        />
        <Kpi label="Acciones eficaces" value={pct(d.correctiveActions.effectivePct)} />
        <Kpi
          label="Cierre de quejas (mediana)"
          value={days(d.complaintCloseDays.medianDays)}
          hint={`${d.complaintCloseDays.closed} cerradas`}
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <MonthlyBars
          title="No conformidades por mes"
          data={d.monthly}
          series={[
            { key: 'ncOpened', label: 'Detectadas' },
            { key: 'ncClosed', label: 'Cerradas' },
          ]}
        />
        <MonthlyBars
          title="Quejas recibidas por mes"
          data={d.monthly}
          series={[{ key: 'complaints', label: 'Quejas' }]}
        />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>No conformidades por origen</CardTitle>
        </CardHeader>
        <CardContent>
          <MiniTable
            rows={d.ncBySource}
            empty="Sin no conformidades en el período."
            cols={[
              ['Origen', (s) => NC_SOURCE[s.source] ?? s.source],
              ['Cantidad', (s) => s.count, 'text-right'],
            ]}
          />
        </CardContent>
      </Card>
    </div>
  );
}
