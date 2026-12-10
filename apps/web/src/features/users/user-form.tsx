'use client';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { isValidRut, formatRut } from '@atylab/validation';
import { api } from '@/lib/api';
import type { Branch, Role, UserRow } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/misc';

const base = {
  fullName: z.string().trim().min(3, 'Mínimo 3 caracteres').max(160),
  rut: z
    .string()
    .trim()
    .refine((v) => v === '' || isValidRut(v), 'RUT inválido'),
  phone: z
    .string()
    .trim()
    .refine((v) => v === '' || /^[+\d\s()-]{6,30}$/.test(v), 'Teléfono inválido'),
  position: z.string().trim().max(120),
};
export const createUserSchema = z.object({
  email: z.string().trim().toLowerCase().email('Correo electrónico inválido'),
  ...base,
  roleIds: z.array(z.string()).min(1, 'Asigne al menos un rol'),
  branchIds: z.array(z.string()),
});
export const editUserSchema = z.object(base);
export type CreateUserValues = z.infer<typeof createUserSchema>;

export function useRolesAndBranches() {
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api<Role[]>('/roles') });
  const branches = useQuery({
    queryKey: ['branches'],
    queryFn: () => api<Branch[]>('/branches'),
    retry: false,
  });
  return { roles: roles.data ?? [], branches: branches.data ?? [] };
}

function CheckList<T extends { id: string; name: string }>({
  items,
  value,
  onChange,
  render,
}: {
  items: T[];
  value: string[];
  onChange: (v: string[]) => void;
  render?: (i: T) => React.ReactNode;
}) {
  return (
    <div className="grid max-h-56 gap-1.5 overflow-y-auto rounded-md border border-border p-2 sm:grid-cols-2">
      {items.map((i) => (
        <label
          key={i.id}
          className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-background"
        >
          <Checkbox
            checked={value.includes(i.id)}
            onCheckedChange={(c) =>
              onChange(c ? [...value, i.id] : value.filter((x) => x !== i.id))
            }
          />
          {render ? render(i) : i.name}
        </label>
      ))}
    </div>
  );
}

export function RoleBranchFields({
  roleIds,
  branchIds,
  setRoleIds,
  setBranchIds,
  roleError,
}: {
  roleIds: string[];
  branchIds: string[];
  setRoleIds: (v: string[]) => void;
  setBranchIds: (v: string[]) => void;
  roleError?: string;
}) {
  const { roles, branches } = useRolesAndBranches();
  return (
    <>
      <Field
        label="Roles"
        error={roleError}
        hint="Los permisos efectivos son la suma de los roles (con el alcance más amplio)."
      >
        <CheckList
          items={roles.filter((r) => r.active && !r.isExternal)}
          value={roleIds}
          onChange={setRoleIds}
        />
      </Field>
      <Field label="Sucursales" hint="Determina el alcance «sucursal» de los permisos.">
        <CheckList
          items={branches.filter((b) => b.active)}
          value={branchIds}
          onChange={setBranchIds}
          render={(b) => `${b.code} · ${b.name}`}
        />
      </Field>
    </>
  );
}

export function CreateUserForm({
  onSubmit,
  onCancel,
}: {
  onSubmit: (v: CreateUserValues) => Promise<void>;
  onCancel: () => void;
}) {
  const form = useForm<CreateUserValues>({
    resolver: zodResolver(createUserSchema),
    defaultValues: {
      email: '',
      fullName: '',
      rut: '',
      phone: '',
      position: '',
      roleIds: [],
      branchIds: [],
    },
  });
  const e = form.formState.errors;
  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nombre completo" htmlFor="fullName" error={e.fullName?.message}>
          <Input id="fullName" {...form.register('fullName')} />
        </Field>
        <Field label="Correo electrónico" htmlFor="email" error={e.email?.message}>
          <Input id="email" type="email" {...form.register('email')} />
        </Field>
        <Field label="RUT" htmlFor="rut" error={e.rut?.message}>
          <Input
            id="rut"
            placeholder="12.345.678-5"
            {...form.register('rut', {
              onBlur: (ev) =>
                isValidRut(ev.target.value) && form.setValue('rut', formatRut(ev.target.value)),
            })}
          />
        </Field>
        <Field label="Teléfono" htmlFor="phone" error={e.phone?.message}>
          <Input id="phone" placeholder="+56 9 1234 5678" {...form.register('phone')} />
        </Field>
        <Field label="Cargo" htmlFor="position" error={e.position?.message}>
          <Input id="position" {...form.register('position')} />
        </Field>
      </div>
      <RoleBranchFields
        roleIds={form.watch('roleIds')}
        branchIds={form.watch('branchIds')}
        setRoleIds={(v) => form.setValue('roleIds', v, { shouldValidate: true })}
        setBranchIds={(v) => form.setValue('branchIds', v)}
        roleError={e.roleIds?.message}
      />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" loading={form.formState.isSubmitting}>
          Crear usuario
        </Button>
      </DialogFooter>
    </form>
  );
}

export function EditUserForm({
  user,
  onSubmit,
}: {
  user: UserRow;
  onSubmit: (v: z.infer<typeof editUserSchema>) => Promise<void>;
}) {
  const form = useForm<z.infer<typeof editUserSchema>>({
    resolver: zodResolver(editUserSchema),
    values: {
      fullName: user.fullName,
      rut: user.rut ? formatRut(user.rut) : '',
      phone: user.phone ?? '',
      position: user.position ?? '',
    },
  });
  const e = form.formState.errors;
  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nombre completo" htmlFor="efn" error={e.fullName?.message}>
          <Input id="efn" {...form.register('fullName')} />
        </Field>
        <Field label="Correo electrónico">
          <Input value={user.email} disabled />
        </Field>
        <Field label="RUT" htmlFor="erut" error={e.rut?.message}>
          <Input id="erut" {...form.register('rut')} />
        </Field>
        <Field label="Teléfono" htmlFor="eph" error={e.phone?.message}>
          <Input id="eph" {...form.register('phone')} />
        </Field>
        <Field label="Cargo" htmlFor="epos" error={e.position?.message}>
          <Input id="epos" {...form.register('position')} />
        </Field>
      </div>
      <div className="flex justify-end">
        <Button
          type="submit"
          loading={form.formState.isSubmitting}
          disabled={!form.formState.isDirty}
        >
          Guardar cambios
        </Button>
      </div>
    </form>
  );
}
