'use client';
import * as React from 'react';
import { formatDecimal } from '@atylab/validation';
import { Plus, Trash2 } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/misc';
import type { Definition, InputDef, OutputDef } from './types';

const IDENT = /^[A-Za-z_][A-Za-z0-9_]{0,39}$/;
const th = 'p-2 text-left text-xs font-medium text-muted';

/** Editor de la definición de cálculo de un método: datos de entrada, resultados y fórmulas. */
export function DefinitionEditor({
  value,
  onChange,
}: {
  value: Definition;
  onChange: (d: Definition) => void;
}) {
  const setIn = (i: number, p: Partial<InputDef>) =>
    onChange({ ...value, inputs: value.inputs.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const setOut = (i: number, p: Partial<OutputDef>) =>
    onChange({ ...value, outputs: value.outputs.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const keyErr = (k: string) => (k && !IDENT.test(k) ? true : undefined);
  return (
    <div className="space-y-5">
      <section>
        <h4 className="mb-1 text-sm font-semibold text-primary">Datos de entrada</h4>
        <p className="mb-2 text-xs text-muted">
          Lo que registra el laboratorista. El identificador se usa en las fórmulas (letras, números
          y _).
        </p>
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-background">
              <tr>
                <th className={th}>Identificador</th>
                <th className={th}>Nombre</th>
                <th className={th}>Unidad</th>
                <th className={th}>Mín. admisible</th>
                <th className={th}>Máx. admisible</th>
                <th className={th}>Obligatorio</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {value.inputs.map((x, i) => (
                <tr key={i} className="border-t border-border">
                  <td className="p-1.5">
                    <Input
                      aria-label={`Identificador entrada ${i + 1}`}
                      aria-invalid={keyErr(x.key)}
                      value={x.key}
                      onChange={(e) => setIn(i, { key: e.target.value.trim() })}
                    />
                  </td>
                  <td className="p-1.5">
                    <Input
                      aria-label={`Nombre entrada ${i + 1}`}
                      value={x.label}
                      onChange={(e) => setIn(i, { label: e.target.value })}
                    />
                  </td>
                  <td className="w-24 p-1.5">
                    <Input
                      aria-label={`Unidad entrada ${i + 1}`}
                      value={x.unit ?? ''}
                      onChange={(e) => setIn(i, { unit: e.target.value })}
                    />
                  </td>
                  <td className="w-28 p-1.5">
                    <Input
                      aria-label={`Mínimo entrada ${i + 1}`}
                      value={x.min ?? ''}
                      onChange={(e) => setIn(i, { min: e.target.value })}
                    />
                  </td>
                  <td className="w-28 p-1.5">
                    <Input
                      aria-label={`Máximo entrada ${i + 1}`}
                      value={x.max ?? ''}
                      onChange={(e) => setIn(i, { max: e.target.value })}
                    />
                  </td>
                  <td className="w-24 p-1.5 text-center">
                    <Checkbox
                      aria-label={`Obligatorio entrada ${i + 1}`}
                      checked={x.required !== false}
                      onCheckedChange={(v) => setIn(i, { required: v === true })}
                    />
                  </td>
                  <td className="w-10 p-1.5">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Quitar entrada ${i + 1}`}
                      disabled={value.inputs.length === 1}
                      onClick={() =>
                        onChange({ ...value, inputs: value.inputs.filter((_, j) => j !== i) })
                      }
                    >
                      <Trash2 />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Button
          className="mt-2"
          size="sm"
          variant="outline"
          onClick={() =>
            onChange({
              ...value,
              inputs: [...value.inputs, { key: '', label: '', unit: '', required: true }],
            })
          }
        >
          <Plus /> Agregar dato
        </Button>
      </section>
      <section>
        <h4 className="mb-1 text-sm font-semibold text-primary">Resultados calculados</h4>
        <p className="mb-2 text-xs text-muted">
          Se evalúan en orden; cada fórmula puede usar datos de entrada y resultados anteriores.
          Operadores + − * / ^ y funciones sqrt, abs, min, max, avg, round, floor, ceil, ln, log10,
          exp, pow; constante pi. Use punto decimal.
        </p>
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="bg-background">
              <tr>
                <th className={th}>Identificador</th>
                <th className={th}>Nombre</th>
                <th className={th}>Unidad</th>
                <th className={th}>Fórmula</th>
                <th className={th}>Decimales</th>
                <th className={th}>Redondeo</th>
                <th className={th}>Se informa</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {value.outputs.map((x, i) => (
                <tr key={i} className="border-t border-border">
                  <td className="w-36 p-1.5">
                    <Input
                      aria-label={`Identificador resultado ${i + 1}`}
                      aria-invalid={keyErr(x.key)}
                      value={x.key}
                      onChange={(e) => setOut(i, { key: e.target.value.trim() })}
                    />
                  </td>
                  <td className="w-40 p-1.5">
                    <Input
                      aria-label={`Nombre resultado ${i + 1}`}
                      value={x.label}
                      onChange={(e) => setOut(i, { label: e.target.value })}
                    />
                  </td>
                  <td className="w-20 p-1.5">
                    <Input
                      aria-label={`Unidad resultado ${i + 1}`}
                      value={x.unit ?? ''}
                      onChange={(e) => setOut(i, { unit: e.target.value })}
                    />
                  </td>
                  <td className="p-1.5">
                    <Input
                      aria-label={`Fórmula resultado ${i + 1}`}
                      className="font-mono"
                      value={x.formula}
                      onChange={(e) => setOut(i, { formula: e.target.value })}
                    />
                  </td>
                  <td className="w-20 p-1.5">
                    <Input
                      aria-label={`Decimales resultado ${i + 1}`}
                      inputMode="numeric"
                      value={String(x.decimals)}
                      onChange={(e) =>
                        setOut(i, { decimals: Number(e.target.value.replace(/\D/g, '') || 0) })
                      }
                    />
                  </td>
                  <td className="w-32 p-1.5">
                    <NativeSelect
                      aria-label={`Redondeo resultado ${i + 1}`}
                      value={x.rounding ?? 'HALF_UP'}
                      onChange={(e) =>
                        setOut(i, { rounding: e.target.value as OutputDef['rounding'] })
                      }
                    >
                      <option value="HALF_UP">Mitad hacia arriba</option>
                      <option value="HALF_EVEN">Mitad al par</option>
                    </NativeSelect>
                  </td>
                  <td className="w-24 p-1.5 text-center">
                    <Checkbox
                      aria-label={`Se informa resultado ${i + 1}`}
                      checked={x.reported !== false}
                      onCheckedChange={(v) => setOut(i, { reported: v === true })}
                    />
                  </td>
                  <td className="w-10 p-1.5">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Quitar resultado ${i + 1}`}
                      disabled={value.outputs.length === 1}
                      onClick={() =>
                        onChange({ ...value, outputs: value.outputs.filter((_, j) => j !== i) })
                      }
                    >
                      <Trash2 />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Button
          className="mt-2"
          size="sm"
          variant="outline"
          onClick={() =>
            onChange({
              ...value,
              outputs: [
                ...value.outputs,
                {
                  key: '',
                  label: '',
                  unit: '',
                  formula: '',
                  decimals: 2,
                  rounding: 'HALF_UP',
                  reported: true,
                },
              ],
            })
          }
        >
          <Plus /> Agregar resultado
        </Button>
      </section>
    </div>
  );
}

/**
 * Limpia la definición para enviarla a la API: descarta filas completamente vacías
 * y convierte cadenas vacías en null.
 */
export function cleanDefinition(d: Definition): Definition {
  const n = (v?: string | null) => (v && v.trim() !== '' ? v.trim() : null);
  const blank = (...v: (string | null | undefined)[]) => v.every((x) => !x || x.trim() === '');
  return {
    inputs: d.inputs
      .filter((i) => !blank(i.key, i.label, i.unit, i.min, i.max))
      .map((i) => ({
        key: i.key,
        label: i.label.trim(),
        unit: n(i.unit),
        min: n(i.min),
        max: n(i.max),
        required: i.required !== false,
      })),
    outputs: d.outputs
      .filter((o) => !blank(o.key, o.label, o.unit, o.formula))
      .map((o) => ({
        key: o.key,
        label: o.label.trim(),
        unit: n(o.unit),
        formula: o.formula.trim(),
        decimals: o.decimals,
        rounding: o.rounding ?? 'HALF_UP',
        reported: o.reported !== false,
      })),
  };
}

/** Panel para probar la definición con valores de ejemplo (no guarda nada). */
export function PreviewPanel({ definition }: { definition: Definition }) {
  const [vals, setVals] = React.useState<Record<string, string>>({});
  const [out, setOut] = React.useState<{
    results: Record<string, string>;
    trace: { key: string; raw: string }[];
  } | null>(null);
  const [errors, setErrors] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  return (
    <div className="rounded-md border border-border bg-background p-3">
      <h4 className="mb-2 text-sm font-semibold text-primary">Probar cálculo</h4>
      <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {definition.inputs
          .filter((i) => i.key)
          .map((i) => (
            <label key={i.key} className="text-xs">
              {i.label || i.key} {i.unit && <span className="text-muted">({i.unit})</span>}
              <Input
                className="mt-1"
                aria-label={`Valor de prueba ${i.key}`}
                value={vals[i.key] ?? ''}
                onChange={(e) => setVals({ ...vals, [i.key]: e.target.value })}
              />
            </label>
          ))}
      </div>
      <Button
        className="mt-3"
        size="sm"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setErrors([]);
          setOut(null);
          try {
            setOut(
              await api('/test-methods/preview', {
                method: 'POST',
                body: { definition: cleanDefinition(definition), inputs: vals },
              }),
            );
          } catch (e) {
            setErrors(
              e instanceof ApiError
                ? e.details.length
                  ? e.details
                  : [e.message]
                : ['No se pudo calcular'],
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        Calcular
      </Button>
      {errors.length > 0 && (
        <ul role="alert" className="mt-2 list-disc pl-5 text-sm text-danger">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      {out && (
        <table className="mt-3 text-sm">
          <tbody>
            {definition.outputs.map((o) => (
              <tr key={o.key}>
                <td className="pr-4 text-muted">{o.label || o.key}</td>
                <td className="pr-4 font-semibold tabular-nums">
                  {formatDecimal(out.results[o.key])} {o.unit}
                </td>
                <td className="text-xs text-muted">
                  sin redondear: {formatDecimal(out.trace.find((t) => t.key === o.key)?.raw)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
