'use client';
import * as React from 'react';
import Link from 'next/link';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import { toast } from 'sonner';
import {
  Ban,
  KeyRound,
  LogOut,
  MoreHorizontal,
  Plus,
  Power,
  PowerOff,
  ShieldOff,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import { formatDateTime, formatRut } from '@atylab/validation';
import { api, type Paginated } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import type { UserRow } from '@/lib/types';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown';
import { Input, NativeSelect } from '@/components/ui/input';
import {
  CreateUserForm,
  useRolesAndBranches,
  type CreateUserValues,
} from '@/features/users/user-form';
import { ReasonDialog } from '@/features/users/reason-dialog';
import { SecretDialog } from '@/features/users/secret-dialog';
import { StatusBadge } from '@/features/users/status-badge';
import { UserDetailDialog } from '@/features/users/user-detail';

type ActionKey =
  | 'block'
  | 'unblock'
  | 'activate'
  | 'deactivate'
  | 'reset-password'
  | 'reset-mfa'
  | 'revoke-sessions';
const ACTIONS: Record<
  ActionKey,
  { title: string; description: string; confirm: string; danger?: boolean; success: string }
> = {
  block: {
    title: 'Bloquear usuario',
    description: 'El usuario no podrá ingresar y se cerrarán sus sesiones abiertas.',
    confirm: 'Bloquear',
    danger: true,
    success: 'Usuario bloqueado',
  },
  unblock: {
    title: 'Desbloquear usuario',
    description: 'Se levantará el bloqueo administrativo o por intentos fallidos.',
    confirm: 'Desbloquear',
    success: 'Usuario desbloqueado',
  },
  activate: {
    title: 'Reactivar usuario',
    description: 'El usuario podrá volver a ingresar con su contraseña vigente.',
    confirm: 'Reactivar',
    success: 'Usuario reactivado',
  },
  deactivate: {
    title: 'Desactivar usuario',
    description: 'El usuario no podrá ingresar. Su historial se conserva íntegro.',
    confirm: 'Desactivar',
    danger: true,
    success: 'Usuario desactivado',
  },
  'reset-password': {
    title: 'Restablecer contraseña',
    description: 'Se generará una contraseña temporal y se cerrarán sus sesiones.',
    confirm: 'Restablecer',
    success: 'Contraseña restablecida',
  },
  'reset-mfa': {
    title: 'Restablecer MFA',
    description: 'Se eliminará el segundo factor; el usuario deberá configurarlo nuevamente.',
    confirm: 'Restablecer MFA',
    danger: true,
    success: 'MFA restablecido',
  },
  'revoke-sessions': {
    title: 'Cerrar sesiones',
    description: 'Se cerrarán todas las sesiones abiertas del usuario.',
    confirm: 'Cerrar sesiones',
    success: 'Sesiones cerradas',
  },
};

export default function UsersPage() {
  const { can, me } = useAuth();
  const qc = useQueryClient();
  const { roles } = useRolesAndBranches();
  const [page, setPage] = React.useState(1);
  const [q, setQ] = React.useState('');
  const [search, setSearch] = React.useState('');
  const [status, setStatus] = React.useState('');
  const [roleId, setRoleId] = React.useState('');
  const [sorting, setSorting] = React.useState<SortingState>([{ id: 'fullName', desc: false }]);
  const [creating, setCreating] = React.useState(false);
  const [secret, setSecret] = React.useState<{ value: string; email: string } | null>(null);
  const [detailId, setDetailId] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState<{ user: UserRow; action: ActionKey } | null>(null);

  React.useEffect(() => {
    const t = setTimeout(() => {
      setSearch(q);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const sort = sorting[0] ? `${sorting[0].id}:${sorting[0].desc ? 'desc' : 'asc'}` : undefined;
  const { data, isLoading } = useQuery({
    queryKey: ['users', { page, search, status, roleId, sort }],
    queryFn: () =>
      api<Paginated<UserRow>>('/users', {
        query: { page, pageSize: 20, q: search, status, roleId, sort },
      }),
    placeholderData: keepPreviousData,
  });

  async function create(values: CreateUserValues) {
    try {
      const r = await api<{ user: UserRow; temporaryPassword: string }>('/users', {
        method: 'POST',
        body: {
          ...values,
          rut: values.rut || undefined,
          phone: values.phone || undefined,
          position: values.position || undefined,
        },
      });
      setCreating(false);
      setSecret({ value: r.temporaryPassword, email: r.user.email });
      await qc.invalidateQueries({ queryKey: ['users'] });
    } catch (e) {
      toastError(e);
    }
  }

  async function runAction(reason: string) {
    if (!pending) return;
    const cfg = ACTIONS[pending.action];
    try {
      const r = await api<{ temporaryPassword?: string }>(
        `/users/${pending.user.id}/${pending.action}`,
        { method: 'POST', body: { reason } },
      );
      toast.success(cfg.success);
      if (r?.temporaryPassword)
        setSecret({ value: r.temporaryPassword, email: pending.user.email });
      await qc.invalidateQueries({ queryKey: ['users'] });
    } catch (e) {
      toastError(e);
      throw e;
    }
  }

  const isAdmin = can('usuarios:administrar', 'global');
  const columns: ColumnDef<UserRow, unknown>[] = [
    {
      accessorKey: 'fullName',
      header: 'Nombre',
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-foreground">{row.original.fullName}</div>
          <div className="text-xs text-muted">{row.original.email}</div>
        </div>
      ),
    },
    {
      id: 'rut',
      header: 'RUT',
      enableSorting: false,
      cell: ({ row }) => (row.original.rut ? formatRut(row.original.rut) : '—'),
    },
    {
      id: 'roles',
      header: 'Roles',
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex max-w-xs flex-wrap gap-1">
          {row.original.roles.map((r) => (
            <Badge key={r.id} tone="primary">
              {r.name}
            </Badge>
          ))}
        </div>
      ),
    },
    {
      accessorKey: 'status',
      header: 'Estado',
      cell: ({ row }) => <StatusBadge user={row.original} />,
    },
    {
      id: 'mfa',
      header: 'MFA',
      enableSorting: false,
      cell: ({ row }) =>
        row.original.mfaEnabled ? (
          <ShieldCheck className="size-4 text-success" aria-label="MFA activo" />
        ) : (
          <span className="text-xs text-muted">No</span>
        ),
    },
    {
      accessorKey: 'lastLoginAt',
      header: 'Último ingreso',
      cell: ({ row }) =>
        row.original.lastLoginAt ? formatDateTime(row.original.lastLoginAt) : 'Nunca',
    },
    {
      id: 'acciones',
      header: '',
      enableSorting: false,
      cell: ({ row }) => {
        const u = row.original;
        if (u.id === me?.id) return null;
        const open = (action: ActionKey) => setPending({ user: u, action });
        return (
          <div onClick={(e) => e.stopPropagation()}>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={`Acciones para ${u.fullName}`}>
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                {isAdmin && (
                  <>
                    <DropdownMenuItem onSelect={() => open('reset-password')}>
                      <KeyRound /> Restablecer contraseña
                    </DropdownMenuItem>
                    {u.mfaEnabled && (
                      <DropdownMenuItem onSelect={() => open('reset-mfa')}>
                        <ShieldOff /> Restablecer MFA
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onSelect={() => open('revoke-sessions')}>
                      <LogOut /> Cerrar sesiones
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    {u.status === 'BLOQUEADO' || u.temporarilyLocked ? (
                      <DropdownMenuItem onSelect={() => open('unblock')}>
                        <Unlock /> Desbloquear
                      </DropdownMenuItem>
                    ) : (
                      u.status === 'ACTIVO' && (
                        <DropdownMenuItem danger onSelect={() => open('block')}>
                          <Ban /> Bloquear
                        </DropdownMenuItem>
                      )
                    )}
                  </>
                )}
                {u.status === 'INACTIVO'
                  ? can('usuarios:editar', 'global') && (
                      <DropdownMenuItem onSelect={() => open('activate')}>
                        <Power /> Reactivar
                      </DropdownMenuItem>
                    )
                  : can('usuarios:anular', 'global') && (
                      <DropdownMenuItem danger onSelect={() => open('deactivate')}>
                        <PowerOff /> Desactivar
                      </DropdownMenuItem>
                    )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      },
    },
  ];

  return (
    <RequirePermission code="usuarios:ver">
      <PageHeader
        title="Usuarios y permisos"
        description="Cuentas del personal de ATYLAB, roles asignados, estado de acceso y actividad."
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href="/usuarios/roles">Roles y permisos</Link>
            </Button>
            {can('usuarios:crear', 'global') && (
              <Button onClick={() => setCreating(true)}>
                <Plus /> Nuevo usuario
              </Button>
            )}
          </>
        }
      />
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_180px_220px]">
        <Input
          placeholder="Buscar por nombre, correo o RUT"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Buscar usuarios"
        />
        <NativeSelect
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          aria-label="Filtrar por estado"
        >
          <option value="">Todos los estados</option>
          <option value="ACTIVO">Activos</option>
          <option value="INACTIVO">Inactivos</option>
          <option value="BLOQUEADO">Bloqueados</option>
        </NativeSelect>
        <NativeSelect
          value={roleId}
          onChange={(e) => {
            setRoleId(e.target.value);
            setPage(1);
          }}
          aria-label="Filtrar por rol"
        >
          <option value="">Todos los roles</option>
          {roles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </NativeSelect>
      </div>
      <DataTable
        columns={columns}
        data={data?.data ?? []}
        loading={isLoading}
        page={page}
        total={data?.meta.total}
        onPageChange={setPage}
        sorting={sorting}
        onSortingChange={(s) => {
          setSorting(s);
          setPage(1);
        }}
        onRowClick={(u) => setDetailId(u.id)}
        emptyTitle="No se encontraron usuarios"
        emptyDescription="Ajuste los filtros de búsqueda."
      />

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent
          wide
          title="Nuevo usuario"
          description="Se generará una contraseña temporal que el usuario deberá cambiar en su primer ingreso."
        >
          <CreateUserForm onSubmit={create} onCancel={() => setCreating(false)} />
        </DialogContent>
      </Dialog>
      <SecretDialog
        secret={secret?.value ?? null}
        email={secret?.email}
        onClose={() => setSecret(null)}
      />
      <UserDetailDialog userId={detailId} onClose={() => setDetailId(null)} />
      {pending && (
        <ReasonDialog
          open={!!pending}
          onOpenChange={(o) => !o && setPending(null)}
          title={`${ACTIONS[pending.action].title}: ${pending.user.fullName}`}
          description={ACTIONS[pending.action].description}
          confirmLabel={ACTIONS[pending.action].confirm}
          danger={ACTIONS[pending.action].danger}
          onConfirm={runAction}
        />
      )}
    </RequirePermission>
  );
}
