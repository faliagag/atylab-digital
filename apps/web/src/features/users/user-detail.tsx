'use client';
import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { formatDateTime, formatRut } from '@atylab/validation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import type { LoginEventRow, UserRow } from '@/lib/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EditUserForm, RoleBranchFields } from './user-form';
import { StatusBadge } from './status-badge';

interface Activity {
  loginEvents: LoginEventRow[];
  actions: {
    id: string;
    occurredAt: string;
    module: string;
    action: string;
    entity: string;
    result: string;
    reason: string | null;
    userId: string | null;
  }[];
  sessions: {
    id: string;
    ip: string | null;
    userAgent: string | null;
    createdAt: string;
    lastUsedAt: string;
  }[];
}

const LOGIN_LABELS: Record<string, string> = {
  EXITO: 'Ingreso exitoso',
  CREDENCIALES_INVALIDAS: 'Credenciales inválidas',
  USUARIO_INACTIVO: 'Usuario inactivo',
  USUARIO_BLOQUEADO: 'Usuario bloqueado',
  BLOQUEO_TEMPORAL: 'Bloqueo temporal',
  MFA_REQUERIDO: 'MFA solicitado',
  MFA_FALLIDO: 'Código MFA incorrecto',
  CIERRE_SESION: 'Cierre de sesión',
  REUTILIZACION_TOKEN: 'Reutilización de token',
};

function RolesTab({ user }: { user: UserRow }) {
  const qc = useQueryClient();
  const [roleIds, setRoleIds] = React.useState(user.roles.map((r) => r.id));
  const [branchIds, setBranchIds] = React.useState(user.branches.map((b) => b.id));
  const [busy, setBusy] = React.useState(false);
  async function save() {
    setBusy(true);
    try {
      const sameRoles =
        [...roleIds].sort().join() ===
        user.roles
          .map((r) => r.id)
          .sort()
          .join();
      const sameBranches =
        [...branchIds].sort().join() ===
        user.branches
          .map((b) => b.id)
          .sort()
          .join();
      if (!sameRoles) await api(`/users/${user.id}/roles`, { method: 'PUT', body: { roleIds } });
      if (!sameBranches)
        await api(`/users/${user.id}/branches`, { method: 'PUT', body: { branchIds } });
      toast.success('Asignaciones actualizadas');
      await qc.invalidateQueries({ queryKey: ['users'] });
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      <RoleBranchFields
        roleIds={roleIds}
        branchIds={branchIds}
        setRoleIds={setRoleIds}
        setBranchIds={setBranchIds}
      />
      <div className="flex justify-end">
        <Button onClick={save} loading={busy}>
          Guardar asignaciones
        </Button>
      </div>
    </div>
  );
}

function ActivityTab({ userId }: { userId: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ['users', userId, 'activity'],
    queryFn: () => api<Activity>(`/users/${userId}/activity`),
  });
  if (isLoading || !data) return <p className="text-sm text-muted">Cargando actividad…</p>;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div>
        <h4 className="mb-2 text-sm font-semibold">Accesos recientes</h4>
        <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-md border border-border text-sm">
          {data.loginEvents.length === 0 && (
            <li className="p-3 text-muted">Sin accesos registrados.</li>
          )}
          {data.loginEvents.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-2 px-3 py-2">
              <span>{LOGIN_LABELS[e.result] ?? e.result}</span>
              <span className="text-xs text-muted">
                {formatDateTime(e.createdAt)} · {e.ip ?? '—'}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h4 className="mb-2 text-sm font-semibold">Acciones auditadas</h4>
        <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-md border border-border text-sm">
          {data.actions.length === 0 && (
            <li className="p-3 text-muted">Sin acciones registradas.</li>
          )}
          {data.actions.map((a) => (
            <li key={a.id} className="px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">
                  {a.module} · {a.action.replaceAll('_', ' ')}
                </span>
                <span className="text-xs text-muted">{formatDateTime(a.occurredAt)}</span>
              </div>
              {a.reason && <p className="text-xs text-muted">{a.reason}</p>}
            </li>
          ))}
        </ul>
      </div>
      <div className="lg:col-span-2">
        <h4 className="mb-2 text-sm font-semibold">Sesiones activas ({data.sessions.length})</h4>
        <ul className="divide-y divide-border rounded-md border border-border text-sm">
          {data.sessions.length === 0 && <li className="p-3 text-muted">Sin sesiones activas.</li>}
          {data.sessions.map((s) => (
            <li key={s.id} className="flex flex-wrap justify-between gap-2 px-3 py-2">
              <span className="truncate">{s.userAgent ?? 'Navegador desconocido'}</span>
              <span className="text-xs text-muted">
                IP {s.ip ?? '—'} · último uso {formatDateTime(s.lastUsedAt)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function UserDetailDialog({
  userId,
  onClose,
}: {
  userId: string | null;
  onClose: () => void;
}) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const { data: user } = useQuery({
    queryKey: ['users', userId],
    queryFn: () => api<UserRow>(`/users/${userId}`),
    enabled: !!userId,
  });
  const update = useMutation({
    mutationFn: (values: object) =>
      api<UserRow>(`/users/${userId}`, {
        method: 'PATCH',
        body: { ...values, version: user!.version },
      }),
    onSuccess: async () => {
      toast.success('Usuario actualizado');
      await qc.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (e) => toastError(e),
  });

  return (
    <Dialog open={!!userId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        wide
        title={user?.fullName ?? 'Usuario'}
        description={
          user ? `${user.email}${user.rut ? ` · RUT ${formatRut(user.rut)}` : ''}` : undefined
        }
      >
        {user && (
          <>
            <div className="mb-4 flex flex-wrap gap-2">
              <StatusBadge user={user} />
              {user.mfaEnabled ? (
                <Badge tone="success">MFA activo</Badge>
              ) : (
                <Badge tone="warning">Sin MFA</Badge>
              )}
              {user.mustChangePassword && <Badge tone="info">Debe cambiar contraseña</Badge>}
              <Badge>
                Último ingreso: {user.lastLoginAt ? formatDateTime(user.lastLoginAt) : 'nunca'}
              </Badge>
            </div>
            {user.blockedReason && user.status === 'BLOQUEADO' && (
              <p className="mb-4 rounded-md bg-red-50 p-3 text-sm text-danger">
                Motivo del bloqueo: {user.blockedReason}
              </p>
            )}
            <Tabs defaultValue="datos">
              <TabsList>
                <TabsTrigger value="datos">Datos</TabsTrigger>
                {can('usuarios:administrar', 'global') && (
                  <TabsTrigger value="roles">Roles y sucursales</TabsTrigger>
                )}
                <TabsTrigger value="actividad">Actividad</TabsTrigger>
              </TabsList>
              <TabsContent value="datos" className="pt-4">
                {can('usuarios:editar') ? (
                  <EditUserForm
                    user={user}
                    onSubmit={async (v) =>
                      void (await update.mutateAsync(v).catch(() => undefined))
                    }
                  />
                ) : (
                  <p className="text-sm text-muted">No tiene permiso para editar usuarios.</p>
                )}
              </TabsContent>
              <TabsContent value="roles" className="pt-4">
                <RolesTab key={user.version} user={user} />
              </TabsContent>
              <TabsContent value="actividad" className="pt-4">
                <ActivityTab userId={user.id} />
              </TabsContent>
            </Tabs>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
