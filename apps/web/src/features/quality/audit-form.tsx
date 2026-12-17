'use client';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/input';
import { PersonSelect, todayIso, useForm } from './common';
import type { AuditDetail } from './types';

/** Plan de una auditoría interna (§8.8). El auditor líder no audita su propia área. */
export function AuditForm({
  audit,
  onSubmit,
  onCancel,
}: {
  audit?: AuditDetail;
  onSubmit: (v: Record<string, unknown>) => Promise<unknown>;
  onCancel: () => void;
}) {
  const { v, set } = useForm({
    title: audit?.title ?? '',
    scope: audit?.scope ?? '',
    criteria: audit?.criteria ?? '',
    area: audit?.area ?? '',
    plannedDate: audit?.plannedDate.slice(0, 10) ?? todayIso(),
    team: audit?.team ?? '',
  });
  const [lead, setLead] = React.useState(audit?.leadAuditor.id ?? '');
  const [auditee, setAuditee] = React.useState(audit?.auditee?.id ?? '');
  const [busy, setBusy] = React.useState(false);
  const sameLead = !!lead && lead === auditee;
  const valid =
    v.title.trim().length >= 5 &&
    v.scope.trim().length >= 5 &&
    v.criteria.trim().length >= 3 &&
    !!lead &&
    !sameLead;
  async function submit() {
    setBusy(true);
    await onSubmit({ ...v, leadAuditorId: lead, auditeeId: auditee || null });
    setBusy(false);
  }
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Título" htmlFor="a-title">
            <Input id="a-title" value={v.title} onChange={set('title')} />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Alcance" htmlFor="a-scope" hint="Procesos, ensayos, sucursales y período">
            <Textarea id="a-scope" value={v.scope} onChange={set('scope')} />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field
            label="Criterios"
            htmlFor="a-crit"
            hint="Cláusulas de la norma, procedimientos y métodos contra los que se audita"
          >
            <Textarea id="a-crit" value={v.criteria} onChange={set('criteria')} />
          </Field>
        </div>
        <Field label="Área auditada" htmlFor="a-area">
          <Input id="a-area" value={v.area} onChange={set('area')} />
        </Field>
        <Field label="Fecha planificada" htmlFor="a-date">
          <Input id="a-date" type="date" value={v.plannedDate} onChange={set('plannedDate')} />
        </Field>
        <Field label="Auditor líder" htmlFor="a-lead">
          <PersonSelect id="a-lead" value={lead} onChange={setLead} />
        </Field>
        <Field
          label="Responsable del área auditada"
          htmlFor="a-auditee"
          hint={sameLead ? undefined : 'Opcional'}
        >
          <PersonSelect id="a-auditee" value={auditee} onChange={setAuditee} empty="Sin indicar" />
        </Field>
        {sameLead && (
          <p className="text-xs text-danger sm:col-span-2">
            El auditor líder no puede auditar el área de la que es responsable.
          </p>
        )}
        <div className="sm:col-span-2">
          <Field label="Equipo auditor" htmlFor="a-team" hint="Otros auditores u observadores">
            <Input id="a-team" value={v.team} onChange={set('team')} />
          </Field>
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
        <Button loading={busy} disabled={!valid} onClick={submit}>
          Guardar
        </Button>
      </DialogFooter>
    </>
  );
}
