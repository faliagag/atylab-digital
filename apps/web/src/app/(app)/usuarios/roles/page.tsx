'use client';
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Lock, Plus, Trash2, Users } from 'lucide-react';
import { ACTIONS, MODULES, type Action, type Scope } from '@atylab/permissions';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import type { Role } from '@/lib/types';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/input';
import { cn } from '@/lib/utils';

interface RoleDetail extends Omit<Role, 'userCount' | 'permissionCount'> {
  permissions: { code: string; scope: Scope }[];
  users: { id: string; fullName: string; email: string; status: string }[];
}

const ACTION_KEYS = Object.keys(ACTIONS) as Action[];
const SCOPE_CYCLE: (Scope | null)[] = [null, 'propio', 'sucursal', 'global'];
const SCOPE_STYLE: Record<Scope, string> = {
  propio: 'bg-amber-100 text-amber-800',
  sucursal: 'bg-blue-100 text-blue-800',
  global: 'bg-green-100 text-green-800',
};
const SCOPE_SHORT: Record<Scope, string> = { propio: 'P', sucursal: 'S', global: 'G' };

const roleSchema = z.object({
  name: z.string().trim().min(3, 'Mínimo 3 caracteres').max(100),
  key: z.string().regex(/^[a-z][a-z0-9_]{2,59}$/, 'Minúsculas, números y guion bajo'),
  description: z.string().max(500),
});

function slug(s: string) {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 60);
}

function CreateRoleDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onCreated: (id: string) => void;
}) {
  const form = useForm<z.infer<typeof roleSchema>>({
    resolver: zodResolver(roleSchema),
    defaultValues: { name: '', key: '', description: '' },
  });
  const e = form.formState.errors;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Nuevo rol"
        description="Cree el rol y luego configure sus permisos en la matriz."
      >
        <form
          noValidate
          className="space-y-4"
          onSubmit={form.handleSubmit(async (v) => {
            try {
              const r = await api<Role>('/roles', {
                method: 'POST',
                body: { ...v, description: v.description || undefined },
              });
              toast.success('Rol creado');
              form.reset();
              onCreated(r.id);
            } catch (err) {
              toastError(err);
            }
          })}
        >
          <Field label="Nombre" htmlFor="rn" error={e.name?.message}>
            <Input
              id="rn"
              {...form.register('name', {
                onChange: (ev) => form.setValue('key', slug(ev.target.value)),
              })}
            />
          </Field>
          <Field
            label="Clave interna"
            htmlFor="rk"
            error={e.key?.message}
            hint="Identificador estable; no se puede cambiar después."
          >
            <Input id="rk" {...form.register('key')} />
          </Field>
          <Field label="Descripción" htmlFor="rd">
            <Textarea id="rd" {...form.register('description')} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={form.formState.isSubmitting}>
              Crear rol
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PermissionMatrix({ role, editable }: { role: RoleDetail; editable: boolean }) {
  const qc = useQueryClient();
  const initial = React.useMemo(
    () =>
      Object.fromEntries(role.permissions.map((p) => [p.code, p.scope])) as Record<string, Scope>,
    [role],
  );
  const [grants, setGrants] = React.useState(initial);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => setGrants(initial), [initial]);
  const dirty =
    JSON.stringify(Object.entries(grants).sort()) !==
    JSON.stringify(Object.entries(initial).sort());

  function cycle(code: string) {
    setGrants((g) => {
      const allowed = role.isExternal ? [null, 'propio'] : SCOPE_CYCLE;
      const idx = allowed.indexOf(g[code] ?? null);
      const next = allowed[(idx + 1) % allowed.length] as Scope | null;
      const copy = { ...g };
      if (next) copy[code] = next;
      else delete copy[code];
      return copy;
    });
  }

  async function save() {
    setBusy(true);
    try {
      await api(`/roles/${role.id}/permissions`, {
        method: 'PUT',
        body: {
          version: role.version,
          grants: Object.entries(grants).map(([code, scope]) => ({ code, scope })),
        },
      });
      toast.success('Permisos actualizados');
      await qc.invalidateQueries({ queryKey: ['roles'] });
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3 text-xs text-muted">
        <span>Alcance:</span>
        {(['propio', 'sucursal', 'global'] as Scope[]).map((s) => (
          <span key={s} className="flex items-center gap-1">
            <span
              className={cn(
                'inline-flex size-5 items-center justify-center rounded font-semibold',
                SCOPE_STYLE[s],
              )}
            >
              {SCOPE_SHORT[s]}
            </span>{' '}
            {s}
          </span>
        ))}
        {editable && <span>· Haga clic en una celda para cambiar el alcance.</span>}
      </div>
      <div className="overflow-x-auto rounded-md border border-border">
        <table className="w-full text-xs">
          <thead className="bg-slate-50">
            <tr>
              <th className="sticky left-0 bg-slate-50 px-3 py-2 text-left font-semibold">
                Módulo
              </th>
              {ACTION_KEYS.map((a) => (
                <th key={a} className="px-2 py-2 font-semibold">
                  {ACTIONS[a]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {MODULES.map((m) => (
              <tr key={m.key} className="hover:bg-slate-50">
                <td className="sticky left-0 bg-surface px-3 py-1.5 font-medium whitespace-nowrap">
                  {m.label}
                </td>
                {ACTION_KEYS.map((a) => {
                  if (!(m.actions as readonly string[]).includes(a))
                    return (
                      <td key={a} className="text-center text-slate-300">
                        —
                      </td>
                    );
                  const code = `${m.key}:${a}`;
                  const scope = grants[code];
                  return (
                    <td key={a} className="text-center">
                      <button
                        type="button"
                        disabled={!editable}
                        onClick={() => cycle(code)}
                        aria-label={`${m.label} · ${ACTIONS[a]}: ${scope ?? 'sin permiso'}`}
                        className={cn(
                          'inline-flex size-6 items-center justify-center rounded font-semibold',
                          scope
                            ? SCOPE_STYLE[scope]
                            : 'border border-dashed border-slate-300 text-slate-300',
                          editable && 'cursor-pointer hover:ring-2 hover:ring-secondary/40',
                        )}
                      >
                        {scope ? SCOPE_SHORT[scope] : '·'}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editable && (
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" disabled={!dirty} onClick={() => setGrants(initial)}>
            Descartar
          </Button>
          <Button disabled={!dirty} loading={busy} onClick={save}>
            Guardar permisos
          </Button>
        </div>
      )}
    </div>
  );
}

export default function RolesPage() {
  const { can, me } = useAuth();
  const qc = useQueryClient();
  const [selected, setSelected] = React.useState<string | null>(null);
  const [creating, setCreating] = React.useState(false);
  const { data: roles = [] } = useQuery({
    queryKey: ['roles'],
    queryFn: () => api<Role[]>('/roles'),
  });
  const current = selected ?? roles[0]?.id ?? null;
  const { data: detail } = useQuery({
    queryKey: ['roles', current],
    queryFn: () => api<RoleDetail>(`/roles/${current}`),
    enabled: !!current,
  });
  const admin = can('usuarios:administrar', 'global');
  const isSuper = me?.roles.some((r) => r.key === 'superadministrador');
  const editable =
    !!detail &&
    admin &&
    detail.key !== 'superadministrador' &&
    (isSuper || !me?.roles.some((r) => r.id === detail.id));

  return (
    <RequirePermission code="usuarios:ver">
      <PageHeader
        title="Roles y permisos"
        description="Permisos configurables por módulo, acción y alcance. La API valida cada solicitud con esta configuración."
        actions={
          admin && (
            <Button onClick={() => setCreating(true)}>
              <Plus /> Nuevo rol
            </Button>
          )
        }
      />
      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        <Card className="h-fit">
          <ul className="divide-y divide-border">
            {roles.map((r) => (
              <li key={r.id}>
                <button
                  onClick={() => setSelected(r.id)}
                  className={cn(
                    'flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-2.5 text-left text-sm hover:bg-background',
                    current === r.id && 'bg-background font-semibold text-primary',
                  )}
                >
                  <span className="truncate">{r.name}</span>
                  <span className="flex shrink-0 items-center gap-1 text-xs text-muted">
                    {r.isExternal && <Badge tone="info">Externo</Badge>}
                    {!r.active && <Badge>Inactivo</Badge>}
                    <Users className="size-3" /> {r.userCount}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
        {detail && (
          <Card>
            <CardHeader className="flex-row items-start justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  {detail.name}{' '}
                  {detail.isSystem && (
                    <Badge tone="primary">
                      <Lock className="size-3" /> Rol base
                    </Badge>
                  )}
                </CardTitle>
                <CardDescription>{detail.description ?? 'Sin descripción'}</CardDescription>
                <p className="mt-1 text-xs text-muted">
                  {detail.users.length} usuario(s) asignado(s)
                </p>
              </div>
              {admin && !detail.isSystem && detail.users.length === 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    try {
                      await api(`/roles/${detail.id}`, { method: 'DELETE' });
                      toast.success('Rol eliminado');
                      setSelected(null);
                      await qc.invalidateQueries({ queryKey: ['roles'] });
                    } catch (e) {
                      toastError(e);
                    }
                  }}
                >
                  <Trash2 /> Eliminar rol
                </Button>
              )}
            </CardHeader>
            <CardContent>
              {detail.key === 'superadministrador' && (
                <p className="mb-3 rounded-md bg-background p-3 text-xs text-muted">
                  El rol Superadministrador es inmutable. No incluye la firma de informes: la firma
                  es un acto personal del titular del certificado.
                </p>
              )}
              <PermissionMatrix
                key={`${detail.id}-${detail.version}`}
                role={detail}
                editable={editable}
              />
            </CardContent>
          </Card>
        )}
      </div>
      <CreateRoleDialog
        open={creating}
        onOpenChange={setCreating}
        onCreated={async (id) => {
          setCreating(false);
          await qc.invalidateQueries({ queryKey: ['roles'] });
          setSelected(id);
        }}
      />
    </RequirePermission>
  );
}
