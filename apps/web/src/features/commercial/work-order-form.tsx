'use client';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/input';
import { LineEditor, newLine, toApiLines, type EditableLine } from './line-editor';
import {
  useActiveClients,
  useActiveServices,
  useBranches,
  useClientProjects,
  useInternalUsers,
} from './pickers';
import type { WorkOrder } from './types';

/** Formulario de OT manual (creación o edición en borrador). */
export function WorkOrderForm({
  initial,
  onSubmit,
  onCancel,
}: {
  initial?: WorkOrder;
  onSubmit: (b: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
}) {
  const [v, setV] = React.useState({
    clientId: initial?.client.id ?? '',
    projectId: initial?.project?.id ?? '',
    branchId: initial?.branch?.id ?? '',
    responsibleId: initial?.responsible?.id ?? '',
    plannedStart: initial?.plannedStart?.slice(0, 10) ?? '',
    plannedEnd: initial?.plannedEnd?.slice(0, 10) ?? '',
    description: initial?.description ?? '',
  });
  const [lines, setLines] = React.useState<EditableLine[]>(
    initial?.items?.map((i) =>
      newLine({
        serviceId: i.serviceId ?? '',
        description: i.serviceId ? '' : i.description,
        unit: i.serviceId ? '' : i.unit,
        quantity: String(Number(i.quantity)),
        unitPrice: String(Number(i.unitPrice)),
      }),
    ) ?? [newLine()],
  );
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const clients = useActiveClients().data ?? [];
  const services = useActiveServices().data ?? [];
  const projects = useClientProjects(v.clientId || undefined).data ?? [];
  const branches = (useBranches().data ?? []).filter((b) => b.active);
  const users = useInternalUsers().data ?? [];
  const set =
    (k: keyof typeof v) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setV({ ...v, [k]: e.target.value, ...(k === 'clientId' ? { projectId: '' } : {}) });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!v.clientId) return setError('Seleccione el cliente');
    if (v.plannedStart && v.plannedEnd && v.plannedEnd < v.plannedStart)
      return setError('El término planificado no puede ser anterior al inicio');
    for (const [i, l] of lines.entries()) {
      if (!/^\d{1,9}(\.\d{1,3})?$/.test(l.quantity.trim()) || Number(l.quantity) <= 0)
        return setError(`Ítem ${i + 1}: cantidad inválida`);
      if (!l.serviceId && (!l.description.trim() || l.unitPrice === ''))
        return setError(`Ítem ${i + 1}: indique descripción y precio, o elija un servicio`);
    }
    setBusy(true);
    try {
      const { clientId, ...rest } = v;
      await onSubmit({
        ...(initial ? {} : { clientId }),
        ...Object.fromEntries(
          Object.entries(rest).map(([k, x]) => [k, x.trim() === '' ? null : x]),
        ),
        items: toApiLines(lines, false),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Cliente" htmlFor="wo-client">
          <NativeSelect
            id="wo-client"
            value={v.clientId}
            onChange={set('clientId')}
            disabled={!!initial}
          >
            <option value="">Seleccione…</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.legalName}
              </option>
            ))}
            {initial && !clients.some((c) => c.id === initial.client.id) && (
              <option value={initial.client.id}>{initial.client.legalName}</option>
            )}
          </NativeSelect>
        </Field>
        <Field label="Obra" htmlFor="wo-project">
          <NativeSelect
            id="wo-project"
            value={v.projectId}
            onChange={set('projectId')}
            disabled={!v.clientId}
          >
            <option value="">Sin obra</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} · {p.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Sucursal" htmlFor="wo-branch">
          <NativeSelect id="wo-branch" value={v.branchId} onChange={set('branchId')}>
            <option value="">Sin asignar</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        {users.length > 0 && (
          <Field label="Responsable" htmlFor="wo-resp">
            <NativeSelect id="wo-resp" value={v.responsibleId} onChange={set('responsibleId')}>
              <option value="">Sin asignar</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}
        <Field label="Inicio planificado" htmlFor="wo-start">
          <Input id="wo-start" type="date" value={v.plannedStart} onChange={set('plannedStart')} />
        </Field>
        <Field label="Término planificado" htmlFor="wo-end">
          <Input id="wo-end" type="date" value={v.plannedEnd} onChange={set('plannedEnd')} />
        </Field>
        <div className="sm:col-span-2 lg:col-span-3">
          <Field label="Descripción / alcance" htmlFor="wo-desc">
            <Textarea
              id="wo-desc"
              value={v.description}
              onChange={set('description')}
              maxLength={2000}
            />
          </Field>
        </div>
      </div>
      <LineEditor lines={lines} onChange={setLines} services={services} showDiscount={false} />
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" loading={busy}>
          {initial ? 'Guardar' : 'Crear OT'}
        </Button>
      </DialogFooter>
    </form>
  );
}
