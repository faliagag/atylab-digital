'use client';
import { z } from 'zod';
import { EntityForm, emptyToNull, type FieldSpec } from '@/features/common/entity-form';
import { useInternalUsers } from '@/features/commercial/pickers';
import { DOC_TYPE, type DocumentDetail } from './documents';

const schema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9.\-/]{1,29}$/, 'Mayúsculas, números, punto, guion o barra (2 a 30)'),
  title: z.string().trim().min(3, 'Mínimo 3 caracteres').max(200),
  type: z.enum(['MANUAL', 'PROCEDIMIENTO', 'INSTRUCTIVO', 'FORMULARIO', 'REGISTRO', 'EXTERNO']),
  area: z.string().trim().max(80),
  ownerId: z.string(),
  reviewMonths: z
    .string()
    .trim()
    .regex(/^(\d{1,3})?$/, 'Número de meses'),
});
type V = z.input<typeof schema>;

export function DocumentForm({
  initial,
  onSubmit,
  onCancel,
}: {
  initial?: DocumentDetail;
  onSubmit: (v: Record<string, unknown>) => Promise<unknown>;
  onCancel: () => void;
}) {
  const users = useInternalUsers().data ?? [];
  const fields: FieldSpec<V>[] = [
    ...(!initial ? [{ name: 'code', label: 'Código', placeholder: 'PG-01' } as FieldSpec<V>] : []),
    {
      name: 'type',
      label: 'Tipo',
      type: 'select',
      options: Object.entries(DOC_TYPE).map(([value, label]) => ({ value, label })),
    },
    { name: 'title', label: 'Título', full: true },
    { name: 'area', label: 'Área o proceso' },
    { name: 'reviewMonths', label: 'Revisión periódica (meses)', placeholder: '24' },
    ...(users.length
      ? [
          {
            name: 'ownerId',
            label: 'Responsable',
            type: 'select',
            options: [
              { value: '', label: 'Sin asignar' },
              ...users.map((u) => ({ value: u.id, label: u.fullName })),
            ],
          } as FieldSpec<V>,
        ]
      : []),
  ];
  return (
    <EntityForm
      key={users.length}
      schema={schema}
      fields={fields}
      defaultValues={{
        code: initial?.code ?? '',
        title: initial?.title ?? '',
        type: (initial?.type as V['type']) ?? 'PROCEDIMIENTO',
        area: initial?.area ?? '',
        ownerId: initial?.owner?.id ?? '',
        reviewMonths: initial?.reviewMonths ? String(initial.reviewMonths) : '',
      }}
      onCancel={onCancel}
      onSubmit={async (v) => {
        const out: Record<string, unknown> = emptyToNull({ ...v });
        out.reviewMonths = v.reviewMonths ? Number(v.reviewMonths) : null;
        if (initial) delete out.code;
        if (!users.length) delete out.ownerId;
        await onSubmit(out);
      }}
    />
  );
}
