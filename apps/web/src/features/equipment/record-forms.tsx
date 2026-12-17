'use client';
import { z } from 'zod';
import { EntityForm, emptyToNull, type FieldSpec } from '@/features/common/entity-form';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Seleccione la fecha');
const optDate = z.string();
const RESULT = [
  { value: 'CONFORME', label: 'Conforme' },
  { value: 'NO_CONFORME', label: 'No conforme' },
];
type Submit = (v: Record<string, unknown>) => Promise<unknown>;
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Santiago' });

const calSchema = z
  .object({
    certificateNumber: z.string().trim().min(1, 'Indique el N° de certificado').max(80),
    provider: z.string().trim().min(2, 'Indique quién calibró').max(200),
    calibratedAt: date,
    dueAt: optDate,
    result: z.enum(['CONFORME', 'NO_CONFORME']),
    evaluation: z.string().trim().max(2000),
  })
  .refine((v) => !v.dueAt || v.dueAt > v.calibratedAt, {
    path: ['dueAt'],
    message: 'El vencimiento debe ser posterior a la calibración',
  });
const CAL_FIELDS: FieldSpec<z.input<typeof calSchema>>[] = [
  { name: 'certificateNumber', label: 'N° de certificado' },
  { name: 'provider', label: 'Laboratorio de calibración' },
  { name: 'calibratedAt', label: 'Fecha de calibración', type: 'date' },
  {
    name: 'dueAt',
    label: 'Vencimiento',
    type: 'date',
    hint: 'Si lo deja vacío se calcula con el intervalo del equipo',
  },
  { name: 'result', label: 'Evaluación contra el criterio', type: 'select', options: RESULT },
  {
    name: 'evaluation',
    label: 'Análisis del certificado',
    type: 'textarea',
    full: true,
    hint: 'Errores e incertidumbre informados frente al criterio de aceptación',
  },
];
export function CalibrationForm({
  onSubmit,
  onCancel,
}: {
  onSubmit: Submit;
  onCancel: () => void;
}) {
  return (
    <EntityForm
      schema={calSchema}
      fields={CAL_FIELDS}
      defaultValues={{
        certificateNumber: '',
        provider: '',
        calibratedAt: today(),
        dueAt: '',
        result: 'CONFORME',
        evaluation: '',
      }}
      onCancel={onCancel}
      submitLabel="Registrar calibración"
      onSubmit={async (v) => {
        await onSubmit(dropEmpty(v));
      }}
    />
  );
}

const verSchema = z.object({
  performedAt: date,
  nextDueAt: optDate,
  result: z.enum(['CONFORME', 'NO_CONFORME']),
  details: z.string().trim().min(5, 'Describa patrón, lecturas y conclusión').max(2000),
});
const VER_FIELDS: FieldSpec<z.input<typeof verSchema>>[] = [
  { name: 'performedAt', label: 'Fecha', type: 'date' },
  {
    name: 'nextDueAt',
    label: 'Próxima verificación',
    type: 'date',
    hint: 'Vacío: se calcula con el intervalo',
  },
  { name: 'result', label: 'Resultado', type: 'select', options: RESULT },
  { name: 'details', label: 'Patrón usado, lecturas y conclusión', type: 'textarea', full: true },
];
export function VerificationForm({
  onSubmit,
  onCancel,
}: {
  onSubmit: Submit;
  onCancel: () => void;
}) {
  return (
    <EntityForm
      schema={verSchema}
      fields={VER_FIELDS}
      defaultValues={{ performedAt: today(), nextDueAt: '', result: 'CONFORME', details: '' }}
      onCancel={onCancel}
      submitLabel="Registrar verificación"
      onSubmit={async (v) => {
        await onSubmit(dropEmpty(v));
      }}
    />
  );
}

const mntSchema = z.object({
  type: z.enum(['PREVENTIVA', 'CORRECTIVA']),
  performedAt: date,
  performedBy: z.string().trim().min(2, 'Indique quién lo ejecutó').max(200),
  description: z.string().trim().min(5, 'Describa el trabajo realizado').max(2000),
  nextDueAt: optDate,
});
const MNT_FIELDS: FieldSpec<z.input<typeof mntSchema>>[] = [
  {
    name: 'type',
    label: 'Tipo',
    type: 'select',
    options: [
      { value: 'PREVENTIVA', label: 'Preventiva' },
      { value: 'CORRECTIVA', label: 'Correctiva' },
    ],
  },
  { name: 'performedAt', label: 'Fecha', type: 'date' },
  { name: 'performedBy', label: 'Ejecutado por (empresa o persona)' },
  { name: 'nextDueAt', label: 'Próximo mantenimiento', type: 'date' },
  { name: 'description', label: 'Trabajo realizado', type: 'textarea', full: true },
];
export function MaintenanceForm({
  onSubmit,
  onCancel,
}: {
  onSubmit: Submit;
  onCancel: () => void;
}) {
  return (
    <EntityForm
      schema={mntSchema}
      fields={MNT_FIELDS}
      defaultValues={{
        type: 'PREVENTIVA',
        performedAt: today(),
        performedBy: '',
        description: '',
        nextDueAt: '',
      }}
      onCancel={onCancel}
      submitLabel="Registrar mantenimiento"
      onSubmit={async (v) => {
        await onSubmit(dropEmpty(v));
      }}
    />
  );
}

/** Quita los campos opcionales vacíos (fechas que el servidor calcula) y deja null en textos. */
function dropEmpty(v: Record<string, unknown>) {
  const out = emptyToNull(v);
  for (const k of ['dueAt', 'nextDueAt']) if (out[k] === null) delete out[k];
  return out;
}
