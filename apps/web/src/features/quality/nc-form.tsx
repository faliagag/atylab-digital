'use client';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/misc';
import { NC_SOURCE, ReportMultiSelect, todayIso, useForm } from './common';

/** Registro de una no conformidad (§7.10 trabajo no conforme, §8.7 acciones correctivas). */
export function NcForm({
  onSubmit,
  onCancel,
}: {
  onSubmit: (v: Record<string, unknown>) => Promise<unknown>;
  onCancel: () => void;
}) {
  const { v, set } = useForm({
    source: 'TRABAJO_NO_CONFORME',
    title: '',
    description: '',
    area: '',
    detectedAt: todayIso(),
    containment: '',
  });
  const [workSuspended, setSuspended] = React.useState(false);
  const [reportIds, setReports] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  const valid = v.title.trim().length >= 5 && v.description.trim().length >= 10;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    await onSubmit({ ...v, workSuspended, reportIds });
    setBusy(false);
  }
  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Field label="Origen" htmlFor="nc-source">
        <NativeSelect id="nc-source" value={v.source} onChange={set('source')}>
          {Object.entries(NC_SOURCE).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Fecha de detección" htmlFor="nc-date">
        <Input id="nc-date" type="date" value={v.detectedAt} onChange={set('detectedAt')} />
      </Field>
      <div className="sm:col-span-2">
        <Field label="Título" htmlFor="nc-title" hint="Mínimo 5 caracteres">
          <Input id="nc-title" value={v.title} onChange={set('title')} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Descripción" htmlFor="nc-desc" hint="Qué se detectó, dónde y la evidencia">
          <Textarea id="nc-desc" value={v.description} onChange={set('description')} />
        </Field>
      </div>
      <Field label="Área / proceso" htmlFor="nc-area">
        <Input id="nc-area" value={v.area} onChange={set('area')} />
      </Field>
      <label className="flex items-center gap-2 self-end pb-2 text-sm">
        <Checkbox checked={workSuspended} onCheckedChange={(c) => setSuspended(c === true)} />
        Se detuvo el trabajo o se retuvieron informes
      </label>
      <div className="sm:col-span-2">
        <Field label="Contención inmediata" htmlFor="nc-cont">
          <Textarea id="nc-cont" value={v.containment} onChange={set('containment')} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field
          label="Informes afectados"
          htmlFor="nc-reports"
          hint="Opcional. Mantenga Ctrl (o Cmd) para elegir varios."
        >
          <ReportMultiSelect id="nc-reports" value={reportIds} onChange={setReports} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
          <Button type="submit" loading={busy} disabled={!valid}>
            Registrar
          </Button>
        </DialogFooter>
      </div>
    </form>
  );
}
