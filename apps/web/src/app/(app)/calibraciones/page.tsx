'use client';
import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { formatDateTime, formatDay } from '@atylab/validation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { NativeSelect } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { MiniTable } from '@/features/common/detail';
import { StatusPill } from '@/features/commercial/status';
import { DUE_KIND, type DueItem } from '@/features/equipment/types';

interface Pending {
  id: string;
  certificateNumber: string;
  provider: string;
  calibratedAt: string;
  dueAt: string;
  result: string;
  recordedAt: string;
  equipment: { id: string; code: string; name: string };
  recordedBy: { id: string; fullName: string } | null;
}

export default function CalibrationsPage() {
  const { can } = useAuth();
  const [days, setDays] = React.useState('30');
  const pending = useQuery({
    queryKey: ['equipment', 'calibrations', 'pending'],
    queryFn: () => api<Pending[]>('/calibrations/pending'),
  });
  const due = useQuery({
    queryKey: ['equipment', 'due', days],
    queryFn: () => api<DueItem[]>('/equipment/due', { query: { days } }),
    enabled: can('equipos:ver'),
  });
  const overdue = (due.data ?? []).filter((d) => d.overdue).length;
  return (
    <RequirePermission code="calibraciones:ver">
      <PageHeader
        title="Calibraciones y vencimientos"
        description="Certificados por aprobar y programa de calibración, verificación y mantenimiento."
      />
      <div className="grid gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Certificados por aprobar</CardTitle>
          </CardHeader>
          <CardContent>
            {pending.isLoading ? (
              <Skeleton className="h-24" />
            ) : (
              <MiniTable
                rows={pending.data ?? []}
                empty="No hay calibraciones pendientes de aprobación."
                rowHref={(c) => `/equipos/${c.equipment.id}`}
                cols={[
                  ['Equipo', (c) => `${c.equipment.code} · ${c.equipment.name}`],
                  ['Certificado', (c) => c.certificateNumber],
                  ['Laboratorio', (c) => c.provider],
                  ['Calibrado', (c) => formatDay(c.calibratedAt)],
                  ['Vence', (c) => formatDay(c.dueAt)],
                  ['Resultado', (c) => <StatusPill status={c.result} />],
                  [
                    'Registrado por',
                    (c) => `${c.recordedBy?.fullName ?? '—'} · ${formatDateTime(c.recordedAt)}`,
                  ],
                ]}
              />
            )}
          </CardContent>
        </Card>
        {can('equipos:ver') && (
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle>
                Programa de vencimientos{' '}
                {overdue > 0 && <Badge tone="danger">{overdue} vencidos</Badge>}
              </CardTitle>
              <NativeSelect
                className="w-48"
                value={days}
                onChange={(e) => setDays(e.target.value)}
                aria-label="Horizonte"
              >
                <option value="0">Sólo vencidos</option>
                <option value="30">Próximos 30 días</option>
                <option value="60">Próximos 60 días</option>
                <option value="90">Próximos 90 días</option>
                <option value="365">Próximos 12 meses</option>
              </NativeSelect>
            </CardHeader>
            <CardContent>
              {due.isLoading ? (
                <Skeleton className="h-24" />
              ) : (
                <MiniTable
                  rows={due.data ?? []}
                  empty="Nada vence en el período."
                  rowHref={(d) => `/equipos/${d.equipmentId}`}
                  cols={[
                    ['Equipo', (d) => `${d.code} · ${d.name}`],
                    ['Actividad', (d) => DUE_KIND[d.kind]],
                    ['Vence', (d) => (d.dueAt ? formatDay(d.dueAt) : 'Sin registro vigente')],
                    [
                      'Situación',
                      (d) =>
                        d.overdue ? (
                          <Badge tone="danger">Vencido</Badge>
                        ) : (
                          <Badge tone="warning">Por vencer</Badge>
                        ),
                    ],
                    ['Sucursal', (d) => d.branch ?? '—'],
                    ['Responsable', (d) => d.responsible ?? '—'],
                  ]}
                />
              )}
            </CardContent>
          </Card>
        )}
      </div>
      <p className="mt-4 text-xs text-muted">
        Los equipos se gestionan desde{' '}
        <Link className="text-secondary hover:underline" href="/equipos">
          Equipos
        </Link>
        .
      </p>
    </RequirePermission>
  );
}
