'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { formatDateTime, formatDay } from '@atylab/validation';
import { api } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/misc';
import { MiniTable } from '@/features/common/detail';
import { StatusPill } from '@/features/commercial/status';
import { NC_SOURCE, RISK_CATEGORY, ScoreBadge } from './common';
import type { CorrectiveAction, Summary } from './types';

function Kpi({
  label,
  value,
  href,
  alert,
}: {
  label: string;
  value: number;
  href: string;
  alert?: string;
}) {
  return (
    <Link
      href={href}
      className="rounded-lg border border-border bg-surface p-4 hover:border-secondary"
    >
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className="text-2xl font-semibold text-primary">{value}</span>
        {alert && <Badge tone="danger">{alert}</Badge>}
      </div>
    </Link>
  );
}

export function SummaryTab() {
  const summary = useQuery({
    queryKey: ['quality-summary'],
    queryFn: () => api<Summary>('/quality/summary'),
  });
  const upcoming = useQuery({
    queryKey: ['quality-upcoming'],
    queryFn: () => api<CorrectiveAction[]>('/quality/upcoming-actions'),
  });
  const s = summary.data;
  if (!s) return <Skeleton className="h-64" />;
  const sources = Object.entries(s.nonconformities.bySource);
  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi
          label="No conformidades abiertas"
          value={s.nonconformities.open}
          href="/no-conformidades"
        />
        <Kpi
          label="Acciones correctivas abiertas"
          value={s.correctiveActions.open}
          href="/acciones-correctivas"
          alert={
            s.correctiveActions.overdue ? `${s.correctiveActions.overdue} vencidas` : undefined
          }
        />
        <Kpi label="Quejas sin cerrar" value={s.complaints.open} href="/calidad?tab=quejas" />
        <Kpi
          label="Riesgos abiertos"
          value={s.risks.open}
          href="/riesgos"
          alert={s.risks.reviewOverdue ? `${s.risks.reviewOverdue} sin revisar` : undefined}
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Acciones que vencen en 15 días</CardTitle>
          </CardHeader>
          <CardContent>
            <MiniTable
              rows={upcoming.data ?? []}
              empty="Sin acciones por vencer."
              rowHref={(a) => `/no-conformidades/${a.nonconformity.id}`}
              cols={[
                ['Acción', (a) => `${a.code} · ${a.nonconformity.code}`],
                ['Responsable', (a) => a.responsible.fullName],
                ['Plazo', (a) => formatDay(a.dueDate)],
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Riesgos de mayor nivel</CardTitle>
          </CardHeader>
          <CardContent>
            <MiniTable
              rows={s.risks.top}
              empty="Sin riesgos abiertos."
              rowHref={() => '/riesgos'}
              cols={[
                ['Riesgo', (r) => `${r.code} · ${r.title}`],
                ['Categoría', (r) => RISK_CATEGORY[r.category]],
                ['Nivel', (r) => <ScoreBadge score={r.score} />],
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Próximas auditorías internas</CardTitle>
          </CardHeader>
          <CardContent>
            <MiniTable
              rows={s.audits.upcoming}
              empty="Sin auditorías planificadas."
              rowHref={(a) => `/auditorias/${a.id}`}
              cols={[
                ['Auditoría', (a) => `${a.code} · ${a.title}`],
                ['Fecha', (a) => formatDay(a.plannedDate)],
                ['Estado', (a) => <StatusPill status={a.status} />],
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>No conformidades abiertas por origen</CardTitle>
          </CardHeader>
          <CardContent>
            {sources.length ? (
              <ul className="grid gap-1 text-sm">
                {sources.map(([k, n]) => (
                  <li key={k} className="flex justify-between border-b border-border/60 py-1">
                    <span>{NC_SOURCE[k] ?? k}</span>
                    <span className="font-semibold">{n}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-4 text-sm text-muted">Sin no conformidades abiertas.</p>
            )}
            <p className="mt-3 text-xs text-muted">
              Última revisión por la dirección aprobada:{' '}
              {s.lastReview
                ? `${s.lastReview.code} del ${formatDay(s.lastReview.reviewDate)}`
                : 'ninguna'}
              .
            </p>
          </CardContent>
        </Card>
      </div>
      <p className="text-xs text-muted">
        Indicadores calculados el {formatDateTime(s.generatedAt)}.
      </p>
    </div>
  );
}
