'use client';
import { Plus, Trash2 } from 'lucide-react';
import { formatCLP } from '@atylab/validation';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/input';
import type { ServiceRow } from './types';

export interface EditableLine {
  key: string;
  serviceId: string;
  description: string;
  unit: string;
  quantity: string;
  unitPrice: string;
  discountPct: string;
}

let n = 0;
export const newLine = (partial: Partial<EditableLine> = {}): EditableLine => ({
  key: `l${++n}`,
  serviceId: '',
  description: '',
  unit: '',
  quantity: '1',
  unitPrice: '',
  discountPct: '0',
  ...partial,
});

/** Total de línea estimado (el cálculo oficial lo hace el servidor con aritmética decimal). */
function estimate(l: EditableLine, svc?: ServiceRow) {
  const price = Number(l.unitPrice || svc?.currentPrice || 0);
  const gross = Math.round(Number(l.quantity || 0) * price);
  return Math.round(gross * (1 - Number(l.discountPct || 0) / 100));
}

export function estimateTotals(lines: EditableLine[], services: ServiceRow[], taxExempt: boolean) {
  const net = lines.reduce(
    (a, l) =>
      a +
      estimate(
        l,
        services.find((s) => s.id === l.serviceId),
      ),
    0,
  );
  const tax = taxExempt ? 0 : Math.round(net * 0.19);
  return { net, tax, total: net + tax };
}

/** Convierte las líneas del editor al formato de la API. */
export function toApiLines(lines: EditableLine[], withDiscount = true) {
  return lines.map((l) => ({
    serviceId: l.serviceId || undefined,
    description: l.description.trim() || undefined,
    unit: l.unit.trim() || undefined,
    quantity: l.quantity.trim(),
    unitPrice: l.unitPrice.trim() === '' ? undefined : Number(l.unitPrice),
    ...(withDiscount ? { discountPct: l.discountPct.trim() || '0' } : {}),
  }));
}

export function LineEditor({
  lines,
  onChange,
  services,
  showDiscount = true,
  taxExempt = false,
}: {
  lines: EditableLine[];
  onChange: (l: EditableLine[]) => void;
  services: ServiceRow[];
  showDiscount?: boolean;
  taxExempt?: boolean;
}) {
  const set = (key: string, patch: Partial<EditableLine>) =>
    onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const t = estimateTotals(lines, services, taxExempt);
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-md border border-border">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-background text-left text-xs text-muted">
            <tr>
              <th className="p-2">Servicio / descripción</th>
              <th className="w-24 p-2">Cantidad</th>
              <th className="w-32 p-2">Precio unit. neto</th>
              {showDiscount && <th className="w-20 p-2">Dcto. %</th>}
              <th className="w-28 p-2 text-right">Total línea</th>
              <th className="w-10 p-2" />
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => {
              const svc = services.find((s) => s.id === l.serviceId);
              return (
                <tr key={l.key} className="border-t border-border align-top">
                  <td className="space-y-1 p-2">
                    <NativeSelect
                      aria-label={`Servicio ítem ${i + 1}`}
                      value={l.serviceId}
                      onChange={(e) => set(l.key, { serviceId: e.target.value })}
                    >
                      <option value="">— Ítem fuera de catálogo —</option>
                      {services.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.code} · {s.name}
                          {s.currentPrice ? ` (${formatCLP(s.currentPrice)})` : ' (sin precio)'}
                        </option>
                      ))}
                    </NativeSelect>
                    {!l.serviceId && (
                      <div className="grid grid-cols-[1fr_100px] gap-1">
                        <Input
                          aria-label={`Descripción ítem ${i + 1}`}
                          placeholder="Descripción"
                          value={l.description}
                          onChange={(e) => set(l.key, { description: e.target.value })}
                        />
                        <Input
                          aria-label={`Unidad ítem ${i + 1}`}
                          placeholder="Unidad"
                          value={l.unit}
                          onChange={(e) => set(l.key, { unit: e.target.value })}
                        />
                      </div>
                    )}
                  </td>
                  <td className="p-2">
                    <Input
                      aria-label={`Cantidad ítem ${i + 1}`}
                      inputMode="decimal"
                      value={l.quantity}
                      onChange={(e) => set(l.key, { quantity: e.target.value })}
                    />
                  </td>
                  <td className="p-2">
                    <Input
                      aria-label={`Precio ítem ${i + 1}`}
                      inputMode="numeric"
                      placeholder={svc?.currentPrice ? String(Number(svc.currentPrice)) : ''}
                      value={l.unitPrice}
                      onChange={(e) => set(l.key, { unitPrice: e.target.value.replace(/\D/g, '') })}
                    />
                  </td>
                  {showDiscount && (
                    <td className="p-2">
                      <Input
                        aria-label={`Descuento ítem ${i + 1}`}
                        inputMode="decimal"
                        value={l.discountPct}
                        onChange={(e) => set(l.key, { discountPct: e.target.value })}
                      />
                    </td>
                  )}
                  <td className="p-2 text-right tabular-nums">{formatCLP(estimate(l, svc))}</td>
                  <td className="p-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Quitar ítem ${i + 1}`}
                      disabled={lines.length === 1}
                      onClick={() => onChange(lines.filter((x) => x.key !== l.key))}
                    >
                      <Trash2 />
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onChange([...lines, newLine()])}
        >
          <Plus /> Agregar ítem
        </Button>
        <dl className="grid grid-cols-[auto_auto] gap-x-6 gap-y-0.5 text-sm">
          <dt className="text-muted">Neto estimado</dt>
          <dd className="text-right tabular-nums">{formatCLP(t.net)}</dd>
          <dt className="text-muted">IVA {taxExempt ? '(exento)' : '19 %'}</dt>
          <dd className="text-right tabular-nums">{formatCLP(t.tax)}</dd>
          <dt className="font-medium">Total estimado</dt>
          <dd className="text-right font-semibold tabular-nums">{formatCLP(t.total)}</dd>
        </dl>
      </div>
      <p className="text-xs text-muted">
        Si deja el precio vacío se usa el precio vigente del catálogo. Cambiar el precio de
        catálogo, usar ítems fuera de catálogo o aplicar descuentos sobre el máximo configurado
        requiere autorización comercial.
      </p>
    </div>
  );
}

/** Tabla de sólo lectura de ítems y totales. */
export function LinesTable({
  items,
  totals,
  showDiscount = true,
  extra,
}: {
  items: {
    id?: string;
    position: number;
    description: string;
    unit?: string;
    quantity: string;
    unitPrice: string;
    discountPct?: string;
    lineTotal: string;
  }[];
  totals?: { label: string; value: string | number; strong?: boolean; negative?: boolean }[];
  showDiscount?: boolean;
  extra?: (i: number) => React.ReactNode;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-muted">
          <tr className="border-b border-border">
            <th className="py-2 pr-2">#</th>
            <th className="py-2 pr-2">Descripción</th>
            <th className="py-2 pr-2 text-right">Cantidad</th>
            <th className="py-2 pr-2 text-right">Precio unit.</th>
            {showDiscount && <th className="py-2 pr-2 text-right">Dcto.</th>}
            <th className="py-2 pr-2 text-right">Total</th>
            {extra && <th className="py-2" />}
          </tr>
        </thead>
        <tbody>
          {items.map((it, i) => (
            <tr key={it.id ?? i} className="border-b border-border/60">
              <td className="py-2 pr-2 text-muted">{it.position}</td>
              <td className="py-2 pr-2">{it.description}</td>
              <td className="py-2 pr-2 text-right tabular-nums">
                {Number(it.quantity).toLocaleString('es-CL')} {it.unit}
              </td>
              <td className="py-2 pr-2 text-right tabular-nums">{formatCLP(it.unitPrice)}</td>
              {showDiscount && (
                <td className="py-2 pr-2 text-right tabular-nums">
                  {Number(it.discountPct ?? 0)} %
                </td>
              )}
              <td className="py-2 pr-2 text-right tabular-nums">{formatCLP(it.lineTotal)}</td>
              {extra && <td className="py-2 text-right">{extra(i)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {totals && (
        <dl className="ml-auto mt-3 grid w-fit grid-cols-[auto_auto] gap-x-6 gap-y-0.5 text-sm">
          {totals.map((t) => (
            <div key={t.label} className="contents">
              <dt className={t.strong ? 'font-medium' : 'text-muted'}>{t.label}</dt>
              <dd className={`text-right tabular-nums ${t.strong ? 'font-semibold' : ''}`}>
                {formatCLP(t.value)}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
