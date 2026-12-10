'use client';
import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { toastError } from '@/lib/errors';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/misc';
import type { WorkOrder } from '@/features/commercial/types';
import { useActiveSampleTypes, useReceivableWorkOrders, useUsableMethods } from './pickers';
import type { Sample } from './types';

const INITIAL = {
  workOrderId: '',
  workOrderItemId: '',
  sampleTypeId: '',
  description: '',
  clientReference: '',
  quantity: '1',
  unit: '',
  samplingDate: '',
  samplingLocation: '',
  sampledBy: '',
  deliveredBy: '',
  condition: 'ADECUADA',
  conditionNotes: '',
  storageLocation: '',
};

/** Recepción de muestra con selección de ensayos (versión vigente de cada método). */
export function ReceiveDialog({
  open,
  onOpenChange,
  onDone,
  workOrderId,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onDone: (s: Sample) => void;
  workOrderId?: string;
}) {
  const [v, setV] = React.useState({ ...INITIAL, workOrderId: workOrderId ?? '' });
  const [methods, setMethods] = React.useState<string[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (open) {
      setV({ ...INITIAL, workOrderId: workOrderId ?? '' });
      setMethods([]);
      setError(null);
    }
  }, [open, workOrderId]);
  const wos = useReceivableWorkOrders(open).data ?? [];
  const types = useActiveSampleTypes().data ?? [];
  const usable = useUsableMethods(open).data ?? [];
  const wo = useQuery({
    queryKey: ['work-orders', v.workOrderId],
    queryFn: () => api<WorkOrder>(`/work-orders/${v.workOrderId}`),
    enabled: open && !!v.workOrderId,
  });
  const set =
    (k: keyof typeof v) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setV({ ...v, [k]: e.target.value });

  async function submit() {
    setError(null);
    if (!v.workOrderId || !v.sampleTypeId || v.description.trim().length < 3 || !v.unit.trim())
      return setError('Complete OT, tipo, descripción y unidad');
    if (!/^\d{1,9}(\.\d{1,3})?$/.test(v.quantity) || Number(v.quantity) <= 0)
      return setError('Cantidad inválida');
    if (v.condition !== 'ADECUADA' && !v.conditionNotes.trim())
      return setError('Describa las observaciones de la condición de recepción');
    setBusy(true);
    try {
      const body = Object.fromEntries(
        Object.entries(v).map(([k, x]) => [k, x.trim() === '' ? null : x.trim()]),
      );
      const s = await api<Sample>('/samples', {
        method: 'POST',
        body: {
          ...body,
          samplingDate: v.samplingDate ? new Date(v.samplingDate).toISOString() : null,
          methodIds: methods,
        },
      });
      onOpenChange(false);
      onDone(s);
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        wide
        title="Recepción de muestra"
        description="Se asigna el código ATY-M y se inicia la cadena de custodia."
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Orden de trabajo" htmlFor="rc-wo">
            <NativeSelect
              id="rc-wo"
              value={v.workOrderId}
              onChange={(e) => setV({ ...v, workOrderId: e.target.value, workOrderItemId: '' })}
              disabled={!!workOrderId}
            >
              <option value="">Seleccione…</option>
              {wos.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.folio} · {w.client.legalName}
                </option>
              ))}
              {workOrderId && !wos.some((w) => w.id === workOrderId) && wo.data && (
                <option value={wo.data.id}>{wo.data.folio}</option>
              )}
            </NativeSelect>
          </Field>
          <Field label="Ítem de la OT" htmlFor="rc-item">
            <NativeSelect
              id="rc-item"
              value={v.workOrderItemId}
              onChange={set('workOrderItemId')}
              disabled={!wo.data}
            >
              <option value="">Sin asociar</option>
              {wo.data?.items?.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.position}. {i.description}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Tipo de muestra" htmlFor="rc-type">
            <NativeSelect id="rc-type" value={v.sampleTypeId} onChange={set('sampleTypeId')}>
              <option value="">Seleccione…</option>
              {types.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.material} · {t.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Descripción" htmlFor="rc-desc">
              <Input
                id="rc-desc"
                value={v.description}
                onChange={set('description')}
                maxLength={1000}
              />
            </Field>
          </div>
          <Field
            label="Identificación del cliente"
            htmlFor="rc-ref"
            hint="Rótulo, elemento, eje, etc."
          >
            <Input
              id="rc-ref"
              value={v.clientReference}
              onChange={set('clientReference')}
              maxLength={120}
            />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Cantidad" htmlFor="rc-qty">
              <Input
                id="rc-qty"
                inputMode="decimal"
                value={v.quantity}
                onChange={set('quantity')}
              />
            </Field>
            <Field label="Unidad" htmlFor="rc-unit">
              <Input
                id="rc-unit"
                placeholder="probeta, kg…"
                value={v.unit}
                onChange={set('unit')}
                maxLength={30}
              />
            </Field>
          </div>
          <Field label="Fecha y hora de muestreo" htmlFor="rc-sd">
            <Input
              id="rc-sd"
              type="datetime-local"
              value={v.samplingDate}
              onChange={set('samplingDate')}
            />
          </Field>
          <Field label="Lugar de muestreo" htmlFor="rc-sl">
            <Input
              id="rc-sl"
              value={v.samplingLocation}
              onChange={set('samplingLocation')}
              maxLength={300}
            />
          </Field>
          <Field label="Muestreado por" htmlFor="rc-sb">
            <Input id="rc-sb" value={v.sampledBy} onChange={set('sampledBy')} maxLength={160} />
          </Field>
          <Field label="Entregado por" htmlFor="rc-db">
            <Input id="rc-db" value={v.deliveredBy} onChange={set('deliveredBy')} maxLength={160} />
          </Field>
          <Field label="Ubicación de almacenamiento" htmlFor="rc-loc">
            <Input
              id="rc-loc"
              value={v.storageLocation}
              onChange={set('storageLocation')}
              maxLength={120}
            />
          </Field>
          <Field label="Condición de recepción" htmlFor="rc-cond">
            <NativeSelect id="rc-cond" value={v.condition} onChange={set('condition')}>
              <option value="ADECUADA">Adecuada</option>
              <option value="CON_OBSERVACIONES">Con observaciones</option>
              <option value="NO_ADECUADA">No adecuada</option>
            </NativeSelect>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Observaciones de recepción" htmlFor="rc-cn">
              <Textarea
                id="rc-cn"
                value={v.conditionNotes}
                onChange={set('conditionNotes')}
                maxLength={1000}
              />
            </Field>
          </div>
        </div>
        <div className="mt-4">
          <p className="mb-2 text-sm font-medium">Ensayos a realizar</p>
          {usable.length === 0 ? (
            <p className="text-sm text-muted">
              No hay métodos con versión vigente. Puede recibir la muestra y agregar ensayos
              después.
            </p>
          ) : (
            <div className="grid max-h-48 gap-1.5 overflow-y-auto rounded-md border border-border p-2 sm:grid-cols-2">
              {usable.map((m) => (
                <label key={m.id} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={methods.includes(m.id)}
                    onCheckedChange={(c) =>
                      setMethods(
                        c === true ? [...methods, m.id] : methods.filter((x) => x !== m.id),
                      )
                    }
                    aria-label={m.name}
                  />
                  <span>
                    <span className="font-mono text-xs">{m.code}</span> {m.name}{' '}
                    <span className="text-xs text-muted">v{m.currentVersion!.number}</span>
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>
        {error && (
          <p role="alert" className="mt-3 text-sm text-danger">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button loading={busy} onClick={submit}>
            Recepcionar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
