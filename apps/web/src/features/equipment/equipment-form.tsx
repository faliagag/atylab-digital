'use client';
import { z } from 'zod';
import { EntityForm, emptyToNull, type FieldSpec } from '@/features/common/entity-form';
import { useBranches, useInternalUsers } from '@/features/commercial/pickers';
import type { EquipmentRow } from './types';

const days = z
  .string()
  .trim()
  .regex(/^(\d{1,4})?$/, 'Número entero de días');
const schema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9][A-Z0-9.\-/]{1,29}$/, 'Mayúsculas, números, punto, guion o barra (2 a 30)'),
    name: z.string().trim().min(3, 'Mínimo 3 caracteres').max(200),
    category: z.string().trim().min(2, 'Indique la categoría').max(80),
    brand: z.string().trim().max(80),
    model: z.string().trim().max(80),
    serialNumber: z.string().trim().max(80),
    measuringRange: z.string().trim().max(200),
    resolution: z.string().trim().max(80),
    branchId: z.string(),
    location: z.string().trim().max(120),
    responsibleId: z.string(),
    requiresCalibration: z.enum(['true', 'false']),
    calibrationIntervalDays: days,
    requiresVerification: z.enum(['true', 'false']),
    verificationIntervalDays: days,
    maintenanceIntervalDays: days,
    acceptanceCriteria: z.string().trim().max(2000),
    notes: z.string().trim().max(2000),
  })
  .refine((v) => v.requiresVerification === 'false' || !!v.verificationIntervalDays, {
    path: ['verificationIntervalDays'],
    message: 'Indique cada cuántos días se verifica',
  });
type V = z.input<typeof schema>;

const YES_NO = [
  { value: 'true', label: 'Sí' },
  { value: 'false', label: 'No' },
];

export function EquipmentForm({
  initial,
  onSubmit,
  onCancel,
}: {
  initial?: EquipmentRow;
  onSubmit: (v: Record<string, unknown>) => Promise<unknown>;
  onCancel: () => void;
}) {
  const branches = useBranches().data ?? [];
  const users = useInternalUsers().data ?? [];
  const fields: FieldSpec<V>[] = [
    ...(!initial
      ? [{ name: 'code', label: 'Código de inventario', placeholder: 'BAL-001' } as FieldSpec<V>]
      : []),
    { name: 'name', label: 'Nombre', full: !!initial },
    { name: 'category', label: 'Categoría', placeholder: 'Balanza, horno, prensa…' },
    { name: 'brand', label: 'Marca' },
    { name: 'model', label: 'Modelo' },
    { name: 'serialNumber', label: 'N° de serie' },
    { name: 'measuringRange', label: 'Rango de medición' },
    { name: 'resolution', label: 'Resolución' },
    ...(branches.length
      ? [
          {
            name: 'branchId',
            label: 'Sucursal',
            type: 'select',
            options: [
              { value: '', label: 'Sin sucursal' },
              ...branches.filter((b) => b.active).map((b) => ({ value: b.id, label: b.name })),
            ],
          } as FieldSpec<V>,
        ]
      : []),
    { name: 'location', label: 'Ubicación' },
    ...(users.length
      ? [
          {
            name: 'responsibleId',
            label: 'Responsable',
            type: 'select',
            options: [
              { value: '', label: 'Sin asignar' },
              ...users.map((u) => ({ value: u.id, label: u.fullName })),
            ],
          } as FieldSpec<V>,
        ]
      : []),
    { name: 'requiresCalibration', label: 'Requiere calibración', type: 'select', options: YES_NO },
    {
      name: 'calibrationIntervalDays',
      label: 'Intervalo de calibración (días)',
      hint: 'Se usa para proponer el vencimiento',
    },
    {
      name: 'requiresVerification',
      label: 'Requiere verificación intermedia',
      type: 'select',
      options: YES_NO,
    },
    { name: 'verificationIntervalDays', label: 'Intervalo de verificación (días)' },
    { name: 'maintenanceIntervalDays', label: 'Intervalo de mantenimiento (días)' },
    {
      name: 'acceptanceCriteria',
      label: 'Criterio de aceptación',
      type: 'textarea',
      full: true,
      hint: 'Error máximo permitido u otro criterio definido por el laboratorio',
    },
    { name: 'notes', label: 'Observaciones', type: 'textarea', full: true },
  ];
  const n = (x: number | null | undefined) => (x == null ? '' : String(x));
  const dv: V = {
    code: initial?.code ?? '',
    name: initial?.name ?? '',
    category: initial?.category ?? '',
    brand: initial?.brand ?? '',
    model: initial?.model ?? '',
    serialNumber: initial?.serialNumber ?? '',
    measuringRange: initial?.measuringRange ?? '',
    resolution: initial?.resolution ?? '',
    branchId: initial?.branch?.id ?? '',
    location: initial?.location ?? '',
    responsibleId: initial?.responsible?.id ?? '',
    requiresCalibration: initial?.requiresCalibration === false ? 'false' : 'true',
    calibrationIntervalDays: n(initial?.calibrationIntervalDays ?? (initial ? null : 365)),
    requiresVerification: initial?.requiresVerification ? 'true' : 'false',
    verificationIntervalDays: n(initial?.verificationIntervalDays),
    maintenanceIntervalDays: n(initial?.maintenanceIntervalDays),
    acceptanceCriteria: initial?.acceptanceCriteria ?? '',
    notes: initial?.notes ?? '',
  };
  return (
    <EntityForm
      key={`${branches.length}-${users.length}`}
      schema={schema}
      fields={fields}
      defaultValues={dv}
      onCancel={onCancel}
      onSubmit={async (v) => {
        const out: Record<string, unknown> = emptyToNull({ ...v });
        out.requiresCalibration = v.requiresCalibration === 'true';
        out.requiresVerification = v.requiresVerification === 'true';
        for (const k of [
          'calibrationIntervalDays',
          'verificationIntervalDays',
          'maintenanceIntervalDays',
        ] as const)
          out[k] = v[k] ? Number(v[k]) : null;
        if (initial) delete out.code;
        if (!branches.length) delete out.branchId;
        if (!users.length) delete out.responsibleId;
        await onSubmit(out);
      }}
    />
  );
}
