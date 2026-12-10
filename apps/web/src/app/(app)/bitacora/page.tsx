'use client';
import * as React from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { toast } from 'sonner';
import { ShieldCheck, ShieldX } from 'lucide-react';
import { formatDateTime } from '@atylab/validation';
import { api, type Paginated } from '@/lib/api';
import { toastError } from '@/lib/errors';
import type { AuditLogRow, LoginEventRow } from '@/lib/types';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, NativeSelect } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { MODULES } from '@atylab/permissions';

const RESULT_TONE = { EXITO: 'success', FALLIDO: 'warning', DENEGADO: 'danger' } as const;
const RESULT_LABEL = { EXITO: 'Éxito', FALLIDO: 'Fallido', DENEGADO: 'Denegado' } as const;

function toIso(date: string, end = false) {
  // Fecha local de Chile (AAAA-MM-DD del selector) → rango del día en UTC aproximado por el navegador
  if (!date) return undefined;
  return new Date(`${date}T${end ? '23:59:59' : '00:00:00'}`).toISOString();
}

function AuditTab() {
  const [page, setPage] = React.useState(1);
  const [module, setModule] = React.useState('');
  const [result, setResult] = React.useState('');
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [q, setQ] = React.useState('');
  const [detail, setDetail] = React.useState<AuditLogRow | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ['audit', { page, module, result, from, to, q }],
    queryFn: () =>
      api<Paginated<AuditLogRow>>('/audit-logs', {
        query: { page, pageSize: 25, module, result, from: toIso(from), to: toIso(to, true), q },
      }),
    placeholderData: keepPreviousData,
  });
  const columns: ColumnDef<AuditLogRow, unknown>[] = [
    {
      id: 'seq',
      header: 'N°',
      cell: ({ row }) => (
        <span className="font-mono text-xs text-muted">{row.original.sequence}</span>
      ),
    },
    {
      id: 'fecha',
      header: 'Fecha y hora',
      cell: ({ row }) => formatDateTime(row.original.occurredAt),
    },
    {
      id: 'usuario',
      header: 'Usuario',
      cell: ({ row }) => row.original.user?.fullName ?? <span className="text-muted">Sistema</span>,
    },
    {
      id: 'accion',
      header: 'Acción',
      cell: ({ row }) => (
        <span>
          {row.original.module} ·{' '}
          <span className="font-medium">{row.original.action.replaceAll('_', ' ')}</span>
        </span>
      ),
    },
    {
      id: 'entidad',
      header: 'Entidad',
      cell: ({ row }) => (
        <span className="text-xs">
          {row.original.entity}
          {row.original.entityId ? ` · ${row.original.entityId.slice(0, 8)}` : ''}
        </span>
      ),
    },
    {
      id: 'resultado',
      header: 'Resultado',
      cell: ({ row }) => (
        <Badge tone={RESULT_TONE[row.original.result]}>{RESULT_LABEL[row.original.result]}</Badge>
      ),
    },
    {
      id: 'ip',
      header: 'IP',
      cell: ({ row }) => <span className="text-xs text-muted">{row.original.ip ?? '—'}</span>,
    },
  ];
  return (
    <>
      <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <Input
          placeholder="Buscar acción, motivo o ID"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          aria-label="Buscar"
        />
        <NativeSelect
          value={module}
          onChange={(e) => {
            setModule(e.target.value);
            setPage(1);
          }}
          aria-label="Módulo"
        >
          <option value="">Todos los módulos</option>
          <option value="seguridad">Seguridad</option>
          {MODULES.map((m) => (
            <option key={m.key} value={m.key}>
              {m.label}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          value={result}
          onChange={(e) => {
            setResult(e.target.value);
            setPage(1);
          }}
          aria-label="Resultado"
        >
          <option value="">Todos los resultados</option>
          <option value="EXITO">Éxito</option>
          <option value="FALLIDO">Fallido</option>
          <option value="DENEGADO">Denegado</option>
        </NativeSelect>
        <Input
          type="date"
          value={from}
          onChange={(e) => {
            setFrom(e.target.value);
            setPage(1);
          }}
          aria-label="Desde"
        />
        <Input
          type="date"
          value={to}
          onChange={(e) => {
            setTo(e.target.value);
            setPage(1);
          }}
          aria-label="Hasta"
        />
      </div>
      <DataTable
        columns={columns}
        data={data?.data ?? []}
        loading={isLoading}
        page={page}
        pageSize={25}
        total={data?.meta.total}
        onPageChange={setPage}
        onRowClick={setDetail}
      />
      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        {detail && (
          <DialogContent
            wide
            title={`Evento N° ${detail.sequence}`}
            description={`${formatDateTime(detail.occurredAt)} · ${detail.user?.fullName ?? 'Sistema'} · IP ${detail.ip ?? '—'}`}
          >
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted">Acción</dt>
                <dd>
                  {detail.module} · {detail.action}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Entidad</dt>
                <dd>
                  {detail.entity} {detail.entityId}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Motivo</dt>
                <dd>{detail.reason ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-muted">Correlación</dt>
                <dd className="font-mono text-xs">{detail.correlationId ?? '—'}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-muted">Huella SHA-256</dt>
                <dd className="break-all font-mono text-xs">{detail.hash}</dd>
              </div>
              <div>
                <dt className="mb-1 text-muted">Valor anterior</dt>
                <dd>
                  <pre className="max-h-64 overflow-auto rounded bg-background p-2 text-xs">
                    {detail.before ? JSON.stringify(detail.before, null, 2) : '—'}
                  </pre>
                </dd>
              </div>
              <div>
                <dt className="mb-1 text-muted">Valor nuevo</dt>
                <dd>
                  <pre className="max-h-64 overflow-auto rounded bg-background p-2 text-xs">
                    {detail.after ? JSON.stringify(detail.after, null, 2) : '—'}
                  </pre>
                </dd>
              </div>
            </dl>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}

const LOGIN_TONE: Record<string, 'success' | 'warning' | 'danger' | 'neutral' | 'info'> = {
  EXITO: 'success',
  CIERRE_SESION: 'neutral',
  MFA_REQUERIDO: 'info',
  REUTILIZACION_TOKEN: 'danger',
  USUARIO_BLOQUEADO: 'danger',
  BLOQUEO_TEMPORAL: 'danger',
};

function LoginTab() {
  const [page, setPage] = React.useState(1);
  const [q, setQ] = React.useState('');
  const { data, isLoading } = useQuery({
    queryKey: ['login-events', { page, q }],
    queryFn: () =>
      api<Paginated<LoginEventRow>>('/login-events', { query: { page, pageSize: 25, q } }),
    placeholderData: keepPreviousData,
  });
  const columns: ColumnDef<LoginEventRow, unknown>[] = [
    {
      id: 'fecha',
      header: 'Fecha y hora',
      cell: ({ row }) => formatDateTime(row.original.createdAt),
    },
    { accessorKey: 'email', header: 'Correo' },
    {
      id: 'resultado',
      header: 'Resultado',
      cell: ({ row }) => (
        <Badge tone={LOGIN_TONE[row.original.result] ?? 'warning'}>
          {row.original.result.replaceAll('_', ' ').toLowerCase()}
        </Badge>
      ),
    },
    { id: 'ip', header: 'IP', cell: ({ row }) => row.original.ip ?? '—' },
    {
      id: 'ua',
      header: 'Navegador',
      cell: ({ row }) => (
        <span className="line-clamp-1 max-w-xs text-xs text-muted">
          {row.original.userAgent ?? '—'}
        </span>
      ),
    },
  ];
  return (
    <>
      <Input
        className="mb-4 max-w-sm"
        placeholder="Buscar por correo"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setPage(1);
        }}
        aria-label="Buscar por correo"
      />
      <DataTable
        columns={columns}
        data={data?.data ?? []}
        loading={isLoading}
        page={page}
        pageSize={25}
        total={data?.meta.total}
        onPageChange={setPage}
      />
    </>
  );
}

export default function AuditPage() {
  const [checking, setChecking] = React.useState(false);
  const [integrity, setIntegrity] = React.useState<{
    valid: boolean;
    checked: number;
    reason?: string;
    firstInvalidSequence?: string;
  } | null>(null);
  async function verify() {
    setChecking(true);
    try {
      const r = await api<typeof integrity>('/audit-logs/verify');
      setIntegrity(r);
      if (r?.valid) toast.success(`Cadena íntegra: ${r.checked} eventos verificados`);
      else toast.error('Se detectó una alteración en la bitácora');
    } catch (e) {
      toastError(e);
    } finally {
      setChecking(false);
    }
  }
  return (
    <RequirePermission code="bitacora:ver">
      <PageHeader
        title="Bitácora de auditoría"
        description="Registro inalterable de acciones y accesos. Cada evento se encadena con huella SHA-256 al anterior."
        actions={
          <Button variant="outline" onClick={verify} loading={checking}>
            <ShieldCheck /> Verificar integridad
          </Button>
        }
      />
      {integrity && (
        <div
          className={`mb-4 flex items-center gap-2 rounded-md border p-3 text-sm ${integrity.valid ? 'border-success/30 bg-green-50 text-success' : 'border-danger/30 bg-red-50 text-danger'}`}
        >
          {integrity.valid ? <ShieldCheck className="size-4" /> : <ShieldX className="size-4" />}
          {integrity.valid
            ? `Cadena íntegra: ${integrity.checked} eventos verificados.`
            : `Alteración detectada en el evento N° ${integrity.firstInvalidSequence}: ${integrity.reason}. Informe al Encargado de calidad y al administrador de infraestructura.`}
        </div>
      )}
      <Tabs defaultValue="acciones">
        <TabsList className="mb-4">
          <TabsTrigger value="acciones">Acciones</TabsTrigger>
          <TabsTrigger value="accesos">Accesos</TabsTrigger>
        </TabsList>
        <TabsContent value="acciones">
          <AuditTab />
        </TabsContent>
        <TabsContent value="accesos">
          <LoginTab />
        </TabsContent>
      </Tabs>
    </RequirePermission>
  );
}
