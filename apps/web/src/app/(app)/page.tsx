'use client';
import { useQuery } from '@tanstack/react-query';
import { Activity, KeyRound, Lock, ShieldAlert, ShieldCheck, UserCheck, Users } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatDateTime } from '@atylab/validation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { PageHeader } from '@/components/layout/app-shell';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/misc';

interface Summary {
  mySessions: number;
  generatedAt: string;
  users?: { active: number; inactive: number; blocked: number; withMfa: number };
  security?: { activeSessions: number; failedLogins24h: number; successfulLogins24h: number };
  loginSeries?: { day: string; exitosos: number; fallidos: number }[];
  audit?: { events24h: number; denied24h: number };
}

function Kpi({
  label,
  value,
  icon: Icon,
  tone = 'text-secondary',
  hint,
}: {
  label: string;
  value: number | string | undefined;
  icon: React.ElementType;
  tone?: string;
  hint?: string;
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-4 p-5">
        <div
          className={`flex size-11 items-center justify-center rounded-lg bg-background ${tone}`}
        >
          <Icon className="size-5" />
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
          {value === undefined ? (
            <Skeleton className="mt-1 h-7 w-12" />
          ) : (
            <p className="text-2xl font-semibold text-foreground">{value}</p>
          )}
          {hint && <p className="text-xs text-muted">{hint}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

export default function HomePage() {
  const { me } = useAuth();
  const { data } = useQuery({
    queryKey: ['dashboard', 'summary'],
    queryFn: () => api<Summary>('/dashboard/summary'),
    refetchInterval: 60_000,
  });
  const series = (data?.loginSeries ?? []).map((d) => ({
    ...d,
    label: d.day.split('-').reverse().slice(0, 2).join('-'),
  }));

  return (
    <>
      <PageHeader
        title={`Bienvenido(a), ${me?.fullName.split(' ')[0] ?? ''}`}
        description={
          data
            ? `Indicadores calculados desde la base de datos · actualizado ${formatDateTime(data.generatedAt)}`
            : 'Cargando indicadores…'
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Mis sesiones activas" value={data?.mySessions} icon={KeyRound} />
        {data?.users && (
          <>
            <Kpi
              label="Usuarios activos"
              value={data.users.active}
              icon={UserCheck}
              tone="text-success"
              hint={`${data.users.inactive} inactivos`}
            />
            <Kpi
              label="Usuarios bloqueados"
              value={data.users.blocked}
              icon={Lock}
              tone={data.users.blocked ? 'text-danger' : 'text-muted'}
            />
            <Kpi
              label="Usuarios con MFA"
              value={data.users.withMfa}
              icon={ShieldCheck}
              tone="text-primary"
              hint={
                data.users.active
                  ? `${Math.round((data.users.withMfa / data.users.active) * 100)} % de los activos`
                  : undefined
              }
            />
          </>
        )}
        {data?.security && (
          <>
            <Kpi label="Sesiones abiertas" value={data.security.activeSessions} icon={Users} />
            <Kpi
              label="Ingresos (24 h)"
              value={data.security.successfulLogins24h}
              icon={Activity}
              tone="text-success"
            />
            <Kpi
              label="Intentos fallidos (24 h)"
              value={data.security.failedLogins24h}
              icon={ShieldAlert}
              tone={data.security.failedLogins24h ? 'text-warning' : 'text-muted'}
            />
          </>
        )}
        {data?.audit && (
          <Kpi
            label="Eventos auditados (24 h)"
            value={data.audit.events24h}
            icon={Activity}
            hint={`${data.audit.denied24h} accesos denegados`}
          />
        )}
      </div>

      {data?.loginSeries && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle>Accesos a la plataforma</CardTitle>
            <CardDescription>
              Inicios de sesión exitosos y fallidos de los últimos 14 días (hora de Chile)
            </CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {series.length === 0 ? (
              <p className="py-16 text-center text-sm text-muted">
                Aún no hay accesos registrados en el período.
              </p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={series} margin={{ left: -20 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Legend />
                  <Bar
                    dataKey="exitosos"
                    name="Exitosos"
                    fill="var(--brand-secondary)"
                    radius={[3, 3, 0, 0]}
                  />
                  <Bar
                    dataKey="fallidos"
                    name="Fallidos"
                    fill="var(--brand-warning)"
                    radius={[3, 3, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      )}

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Estado de la plataforma</CardTitle>
          <CardDescription>
            Fase 1 operativa: seguridad, usuarios, roles, sucursales y bitácora. Los indicadores
            comerciales, de laboratorio, metrología y calidad se incorporan a medida que se
            habilitan sus módulos.
          </CardDescription>
        </CardHeader>
      </Card>
    </>
  );
}
