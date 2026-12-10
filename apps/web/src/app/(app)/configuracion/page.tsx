'use client';
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Pencil, Plus } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import type { Branch } from '@/lib/types';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/misc';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const branchSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{2,20}$/, 'Mayúsculas, números y guion (2 a 20)'),
  name: z.string().trim().min(3, 'Mínimo 3 caracteres').max(120),
  address: z.string().max(200),
  commune: z.string().max(80),
  city: z.string().max(80),
  region: z.string().max(80),
  phone: z.string().refine((v) => v === '' || /^[+\d\s()-]{6,30}$/.test(v), 'Teléfono inválido'),
  active: z.boolean(),
});
type BranchValues = z.infer<typeof branchSchema>;

function BranchDialog({
  branch,
  open,
  onOpenChange,
}: {
  branch: Branch | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const qc = useQueryClient();
  const form = useForm<BranchValues>({
    resolver: zodResolver(branchSchema),
    values: {
      code: branch?.code ?? '',
      name: branch?.name ?? '',
      address: branch?.address ?? '',
      commune: branch?.commune ?? '',
      city: branch?.city ?? '',
      region: branch?.region ?? '',
      phone: branch?.phone ?? '',
      active: branch?.active ?? true,
    },
  });
  const e = form.formState.errors;
  async function submit(v: BranchValues) {
    const clean = Object.fromEntries(
      Object.entries(v).map(([k, val]) => [k, val === '' ? undefined : val]),
    );
    try {
      if (branch)
        await api(`/branches/${branch.id}`, {
          method: 'PATCH',
          body: { ...clean, version: branch.version },
        });
      else {
        const { active: _a, ...rest } = clean;
        await api('/branches', { method: 'POST', body: rest });
      }
      toast.success(branch ? 'Sucursal actualizada' : 'Sucursal creada');
      await qc.invalidateQueries({ queryKey: ['branches'] });
      onOpenChange(false);
    } catch (err) {
      toastError(err);
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={branch ? 'Editar sucursal' : 'Nueva sucursal'}>
        <form onSubmit={form.handleSubmit(submit)} className="grid gap-4 sm:grid-cols-2" noValidate>
          <Field label="Código" htmlFor="bc" error={e.code?.message}>
            <Input id="bc" {...form.register('code')} />
          </Field>
          <Field label="Nombre" htmlFor="bn" error={e.name?.message}>
            <Input id="bn" {...form.register('name')} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Dirección" htmlFor="ba">
              <Input id="ba" {...form.register('address')} />
            </Field>
          </div>
          <Field label="Comuna" htmlFor="bco">
            <Input id="bco" {...form.register('commune')} />
          </Field>
          <Field label="Ciudad" htmlFor="bci">
            <Input id="bci" {...form.register('city')} />
          </Field>
          <Field label="Región" htmlFor="br">
            <Input id="br" {...form.register('region')} />
          </Field>
          <Field label="Teléfono" htmlFor="bp" error={e.phone?.message}>
            <Input id="bp" {...form.register('phone')} />
          </Field>
          {branch && (
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <Checkbox
                checked={form.watch('active')}
                onCheckedChange={(c) => form.setValue('active', !!c, { shouldDirty: true })}
              />{' '}
              Sucursal activa
            </label>
          )}
          <div className="sm:col-span-2">
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancelar
              </Button>
              <Button type="submit" loading={form.formState.isSubmitting}>
                Guardar
              </Button>
            </DialogFooter>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function BranchesTab() {
  const { can } = useAuth();
  const { data = [] } = useQuery({
    queryKey: ['branches'],
    queryFn: () => api<Branch[]>('/branches'),
  });
  const [editing, setEditing] = React.useState<Branch | null>(null);
  const [open, setOpen] = React.useState(false);
  const admin = can('configuracion:administrar', 'global');
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <div>
          <CardTitle>Sucursales</CardTitle>
          <CardDescription>
            Sedes del laboratorio. Definen el alcance «sucursal» de los permisos.
          </CardDescription>
        </div>
        {admin && (
          <Button
            onClick={() => {
              setEditing(null);
              setOpen(true);
            }}
          >
            <Plus /> Nueva sucursal
          </Button>
        )}
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-border rounded-md border border-border">
          {data.map((b) => (
            <li key={b.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <div>
                <div className="font-medium">
                  {b.code} · {b.name} {!b.active && <Badge className="ml-1">Inactiva</Badge>}
                </div>
                <div className="text-xs text-muted">
                  {[b.address, b.commune, b.region].filter(Boolean).join(', ') ||
                    'Sin dirección registrada'}{' '}
                  · {b.userCount} usuario(s)
                </div>
              </div>
              {admin && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Editar ${b.name}`}
                  onClick={() => {
                    setEditing(b);
                    setOpen(true);
                  }}
                >
                  <Pencil />
                </Button>
              )}
            </li>
          ))}
        </ul>
      </CardContent>
      <BranchDialog branch={editing} open={open} onOpenChange={setOpen} />
    </Card>
  );
}

const COLOR_FIELDS: { key: string; label: string }[] = [
  { key: 'primary', label: 'Azul institucional' },
  { key: 'secondary', label: 'Azul secundario' },
  { key: 'background', label: 'Fondo' },
  { key: 'surface', label: 'Superficie' },
  { key: 'text', label: 'Texto' },
  { key: 'success', label: 'Satisfactorio' },
  { key: 'warning', label: 'Advertencia' },
  { key: 'danger', label: 'Error / bloqueo' },
];

function VisualTab() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ['settings'],
    queryFn: () =>
      api<{ key: string; value: Record<string, string>; version: number }[]>('/settings'),
  });
  const setting = data?.find((s) => s.key === 'identidad_visual');
  const [colors, setColors] = React.useState<Record<string, string>>({});
  React.useEffect(() => setColors(setting?.value ?? {}), [setting]);
  const [busy, setBusy] = React.useState(false);
  const editable = can('configuracion:editar', 'global');
  async function save() {
    setBusy(true);
    try {
      await api('/settings/identidad_visual', {
        method: 'PUT',
        body: { value: colors, version: setting?.version ?? 1 },
      });
      toast.success('Identidad visual actualizada');
      await qc.invalidateQueries({ queryKey: ['settings'] });
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Identidad visual</CardTitle>
        <CardDescription>
          Paleta centralizada de la plataforma. Ajústela a la identidad oficial de ATYLAB; el cambio
          aplica a todos los usuarios.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {COLOR_FIELDS.map((f) => (
            <Field key={f.key} label={f.label} htmlFor={`c-${f.key}`}>
              <div className="flex gap-2">
                <input
                  id={`c-${f.key}`}
                  type="color"
                  disabled={!editable}
                  className="h-9 w-12 cursor-pointer rounded border border-border"
                  value={colors[f.key] ?? '#000000'}
                  onChange={(e) => setColors({ ...colors, [f.key]: e.target.value.toUpperCase() })}
                />
                <Input
                  value={colors[f.key] ?? ''}
                  disabled={!editable}
                  onChange={(e) => setColors({ ...colors, [f.key]: e.target.value })}
                />
              </div>
            </Field>
          ))}
        </div>
        {editable && (
          <div className="mt-4 flex justify-end">
            <Button onClick={save} loading={busy}>
              Guardar identidad visual
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function SettingsPage() {
  return (
    <RequirePermission code="configuracion:ver">
      <PageHeader title="Configuración" description="Parámetros generales de la plataforma." />
      <Tabs defaultValue="sucursales">
        <TabsList className="mb-4">
          <TabsTrigger value="sucursales">Sucursales</TabsTrigger>
          <TabsTrigger value="visual">Identidad visual</TabsTrigger>
        </TabsList>
        <TabsContent value="sucursales">
          <BranchesTab />
        </TabsContent>
        <TabsContent value="visual">
          <VisualTab />
        </TabsContent>
      </Tabs>
    </RequirePermission>
  );
}
