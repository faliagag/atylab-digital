'use client';
import { z } from 'zod';
import { isValidRut } from '@atylab/validation';
import { EntityForm, emptyToNull, type FieldSpec } from '@/features/common/entity-form';
import type { ClientRow } from './types';

const opt = (max: number) => z.string().trim().max(max);
export const clientSchema = z.object({
  legalName: z.string().trim().min(2, 'Indique la razón social').max(200),
  rut: z.string().trim().refine(isValidRut, 'RUT inválido'),
  tradeName: opt(200),
  businessActivity: opt(200),
  address: opt(200),
  commune: opt(80),
  city: opt(80),
  region: opt(80),
  phone: z
    .string()
    .trim()
    .refine((v) => v === '' || /^[+\d\s()-]{6,30}$/.test(v), 'Teléfono inválido'),
  email: z
    .string()
    .trim()
    .refine((v) => v === '' || z.email().safeParse(v).success, 'Correo inválido'),
  website: opt(200),
  notes: opt(2000),
});
type V = z.input<typeof clientSchema>;

const FIELDS: FieldSpec<V>[] = [
  { name: 'legalName', label: 'Razón social' },
  { name: 'rut', label: 'RUT', placeholder: '76.123.456-7' },
  { name: 'tradeName', label: 'Nombre de fantasía' },
  { name: 'businessActivity', label: 'Giro' },
  { name: 'address', label: 'Dirección', full: true },
  { name: 'commune', label: 'Comuna' },
  { name: 'city', label: 'Ciudad' },
  { name: 'region', label: 'Región' },
  { name: 'phone', label: 'Teléfono' },
  { name: 'email', label: 'Correo', type: 'email' },
  { name: 'website', label: 'Sitio web' },
  { name: 'notes', label: 'Observaciones', type: 'textarea', full: true },
];

export function ClientForm({
  initial,
  onSubmit,
  onCancel,
}: {
  initial?: ClientRow;
  onSubmit: (v: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
}) {
  const dv = Object.fromEntries(
    FIELDS.map((f) => [f.name, (initial?.[f.name as keyof ClientRow] as string | null) ?? '']),
  ) as V;
  return (
    <EntityForm
      schema={clientSchema}
      fields={FIELDS}
      defaultValues={dv}
      onCancel={onCancel}
      onSubmit={(v) => onSubmit(emptyToNull(v))}
    />
  );
}
