'use client';
import * as React from 'react';
import { todayIso } from '@atylab/validation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/misc';
import { LineEditor, newLine, toApiLines, type EditableLine } from './line-editor';
import {
  useActiveClients,
  useActiveServices,
  useClientContacts,
  useClientProjects,
} from './pickers';
import type { Quotation } from './types';

export interface QuotationPayload {
  clientId?: string;
  projectId: string | null;
  contactId: string | null;
  validUntil: string;
  taxExempt: boolean;
  conditions: string | null;
  notes: string | null;
  items: ReturnType<typeof toApiLines>;
}

/** Formulario de cotización (creación o edición del borrador vigente). */
export function QuotationEditor({
  initial,
  onSubmit,
  onCancel,
}: {
  initial?: Quotation;
  onSubmit: (p: QuotationPayload) => Promise<void>;
  onCancel: () => void;
}) {
  const current = initial?.versions?.find((v) => v.number === initial.currentVersion);
  const [clientId, setClientId] = React.useState(initial?.client.id ?? '');
  const [projectId, setProjectId] = React.useState(initial?.project?.id ?? '');
  const [contactId, setContactId] = React.useState(initial?.contact?.id ?? '');
  const [validUntil, setValidUntil] = React.useState(
    initial?.validUntil.slice(0, 10) ?? todayIso(30),
  );
  const [taxExempt, setTaxExempt] = React.useState(current ? Number(current.taxRate) === 0 : false);
  const [conditions, setConditions] = React.useState(current?.conditions ?? '');
  const [notes, setNotes] = React.useState(current?.notes ?? '');
  const [lines, setLines] = React.useState<EditableLine[]>(
    current?.items.map((i) =>
      newLine({
        serviceId: i.serviceId ?? '',
        description: i.serviceId ? '' : i.description,
        unit: i.serviceId ? '' : i.unit,
        quantity: String(Number(i.quantity)),
        unitPrice: String(Number(i.unitPrice)),
        discountPct: String(Number(i.discountPct ?? 0)),
      }),
    ) ?? [newLine()],
  );
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const clients = useActiveClients().data ?? [];
  const services = useActiveServices().data ?? [];
  const projects = useClientProjects(clientId || undefined).data ?? [];
  const contacts = useClientContacts(clientId || undefined).data ?? [];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!clientId) return setError('Seleccione el cliente');
    if (validUntil < todayIso()) return setError('La validez no puede ser anterior a hoy');
    for (const [i, l] of lines.entries()) {
      if (!/^\d{1,9}(\.\d{1,3})?$/.test(l.quantity.trim()) || Number(l.quantity) <= 0)
        return setError(`Ítem ${i + 1}: cantidad inválida`);
      if (!l.serviceId && (!l.description.trim() || l.unitPrice === ''))
        return setError(`Ítem ${i + 1}: indique descripción y precio, o elija un servicio`);
    }
    setBusy(true);
    try {
      await onSubmit({
        ...(initial ? {} : { clientId }),
        projectId: projectId || null,
        contactId: contactId || null,
        validUntil,
        taxExempt,
        conditions: conditions.trim() || null,
        notes: notes.trim() || null,
        items: toApiLines(lines),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Card>
        <CardHeader>
          <CardTitle>Datos generales</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <Field label="Cliente" htmlFor="q-client">
              <NativeSelect
                id="q-client"
                value={clientId}
                disabled={!!initial}
                onChange={(e) => {
                  setClientId(e.target.value);
                  setProjectId('');
                  setContactId('');
                }}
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
          </div>
          <Field label="Obra" htmlFor="q-project">
            <NativeSelect
              id="q-project"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              disabled={!clientId}
            >
              <option value="">Sin obra</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {p.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Contacto" htmlFor="q-contact">
            <NativeSelect
              id="q-contact"
              value={contactId}
              onChange={(e) => setContactId(e.target.value)}
              disabled={!clientId}
            >
              <option value="">Sin contacto</option>
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.fullName}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Válida hasta" htmlFor="q-valid">
            <Input
              id="q-valid"
              type="date"
              value={validUntil}
              min={todayIso()}
              onChange={(e) => setValidUntil(e.target.value)}
            />
          </Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <Checkbox
              checked={taxExempt}
              onCheckedChange={(v) => setTaxExempt(v === true)}
              aria-label="Exenta de IVA"
            />{' '}
            Exenta de IVA
          </label>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Ítems</CardTitle>
        </CardHeader>
        <CardContent>
          <LineEditor lines={lines} onChange={setLines} services={services} taxExempt={taxExempt} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Condiciones y notas</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Condiciones comerciales"
            htmlFor="q-cond"
            hint="Plazos, forma de pago, alcance. Se incluirán en el documento al cliente."
          >
            <Textarea
              id="q-cond"
              value={conditions}
              onChange={(e) => setConditions(e.target.value)}
              maxLength={4000}
            />
          </Field>
          <Field label="Notas internas" htmlFor="q-notes">
            <Textarea
              id="q-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={2000}
            />
          </Field>
        </CardContent>
      </Card>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" loading={busy}>
          {initial ? 'Guardar borrador' : 'Crear cotización'}
        </Button>
      </div>
    </form>
  );
}
