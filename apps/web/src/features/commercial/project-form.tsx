'use client';
import { z } from 'zod';
import { EntityForm, emptyToNull, type FieldSpec } from '@/features/common/entity-form';
import { useActiveClients, useInternalUsers } from './pickers';
import type { Project } from './types';

const schema = z
  .object({
    clientId: z.string().min(1, 'Seleccione el cliente'),
    name: z.string().trim().min(3, 'Mínimo 3 caracteres').max(200),
    principal: z.string().trim().max(200),
    contractor: z.string().trim().max(200),
    address: z.string().trim().max(200),
    commune: z.string().trim().max(80),
    region: z.string().trim().max(80),
    responsibleId: z.string(),
    startDate: z.string(),
    endDate: z.string(),
    status: z.enum(['PLANIFICADA', 'ACTIVA', 'SUSPENDIDA', 'FINALIZADA', 'ANULADA']),
    notes: z.string().trim().max(2000),
  })
  .refine((v) => !v.startDate || !v.endDate || v.endDate >= v.startDate, {
    path: ['endDate'],
    message: 'El término no puede ser anterior al inicio',
  });
type V = z.input<typeof schema>;

export function ProjectForm({
  initial,
  onSubmit,
  onCancel,
}: {
  initial?: Project;
  onSubmit: (v: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
}) {
  const clients = useActiveClients().data ?? [];
  const users = useInternalUsers().data ?? [];
  const fields: FieldSpec<V>[] = [
    ...(!initial
      ? [
          {
            name: 'clientId',
            label: 'Cliente',
            type: 'select',
            full: true,
            options: [
              { value: '', label: 'Seleccione…' },
              ...clients.map((c) => ({ value: c.id, label: c.legalName })),
            ],
          } as FieldSpec<V>,
        ]
      : []),
    { name: 'name', label: 'Nombre de la obra', full: true },
    { name: 'principal', label: 'Mandante' },
    { name: 'contractor', label: 'Constructora / contratista' },
    { name: 'address', label: 'Dirección', full: true },
    { name: 'commune', label: 'Comuna' },
    { name: 'region', label: 'Región' },
    { name: 'startDate', label: 'Inicio', type: 'date' },
    { name: 'endDate', label: 'Término estimado', type: 'date' },
    ...(users.length
      ? [
          {
            name: 'responsibleId',
            label: 'Responsable ATYLAB',
            type: 'select',
            options: [
              { value: '', label: 'Sin asignar' },
              ...users.map((u) => ({ value: u.id, label: u.fullName })),
            ],
          } as FieldSpec<V>,
        ]
      : []),
    {
      name: 'status',
      label: 'Estado',
      type: 'select',
      options: [
        { value: 'PLANIFICADA', label: 'Planificada' },
        { value: 'ACTIVA', label: 'Activa' },
        { value: 'SUSPENDIDA', label: 'Suspendida' },
        { value: 'FINALIZADA', label: 'Finalizada' },
        { value: 'ANULADA', label: 'Anulada' },
      ],
    },
    { name: 'notes', label: 'Observaciones', type: 'textarea', full: true },
  ];
  const dv: V = {
    clientId: initial?.client.id ?? '',
    name: initial?.name ?? '',
    principal: initial?.principal ?? '',
    contractor: initial?.contractor ?? '',
    address: initial?.address ?? '',
    commune: initial?.commune ?? '',
    region: initial?.region ?? '',
    responsibleId: initial?.responsible?.id ?? '',
    startDate: initial?.startDate?.slice(0, 10) ?? '',
    endDate: initial?.endDate?.slice(0, 10) ?? '',
    status: (initial?.status as V['status']) ?? 'PLANIFICADA',
    notes: initial?.notes ?? '',
  };
  return (
    <EntityForm
      key={`${clients.length}-${users.length}`}
      schema={schema}
      fields={fields}
      defaultValues={dv}
      onCancel={onCancel}
      onSubmit={(v) => {
        const { clientId, ...rest } = emptyToNull(v);
        return onSubmit(initial ? rest : { clientId, ...rest });
      }}
    />
  );
}
