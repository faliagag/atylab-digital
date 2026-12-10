import {
  Dec,
  evaluateNode,
  FormulaError,
  formulaVariables,
  parseFormula,
  type Node,
} from './formula';

export const IDENT = /^[A-Za-z_][A-Za-z0-9_]{0,39}$/;

/** Dato de entrada que registra el laboratorista (p. ej. masa, carga, lectura). */
export interface InputDef {
  key: string;
  label: string;
  unit?: string | null;
  /** Mínimo/máximo físicamente admisible (validación de captura, no criterio de aceptación). */
  min?: string | null;
  max?: string | null;
  required?: boolean;
}

/** Resultado calculado. Las salidas se evalúan en orden y pueden usar salidas anteriores. */
export interface OutputDef {
  key: string;
  label: string;
  unit?: string | null;
  formula: string;
  /** Decimales con que se informa. */
  decimals: number;
  rounding?: 'HALF_UP' | 'HALF_EVEN';
  /** Se informa en el resultado (false = cálculo intermedio). */
  reported?: boolean;
}

export interface CalculationDef {
  inputs: InputDef[];
  outputs: OutputDef[];
}

export interface TraceStep {
  key: string;
  formula: string;
  raw: string;
  value: string;
}

/** Valida la definición completa: identificadores únicos, fórmulas sintácticamente válidas y sin referencias inexistentes o circulares. */
export function validateDefinition(def: CalculationDef): string[] {
  const errors: string[] = [];
  const known = new Set<string>();
  if (!def.inputs.length) errors.push('Defina al menos un dato de entrada');
  if (!def.outputs.length) errors.push('Defina al menos un resultado');
  for (const i of def.inputs) {
    if (!IDENT.test(i.key))
      errors.push(`Identificador inválido «${i.key}» (letras, números y _; empieza con letra)`);
    if (known.has(i.key)) errors.push(`Identificador repetido «${i.key}»`);
    known.add(i.key);
    for (const [k, v] of [
      ['mínimo', i.min],
      ['máximo', i.max],
    ] as const)
      if (v != null && v !== '' && !/^-?\d+(\.\d+)?$/.test(v))
        errors.push(`${i.key}: ${k} no numérico`);
  }
  for (const o of def.outputs) {
    if (!IDENT.test(o.key)) errors.push(`Identificador inválido «${o.key}»`);
    if (known.has(o.key)) errors.push(`Identificador repetido «${o.key}»`);
    if (!Number.isInteger(o.decimals) || o.decimals < 0 || o.decimals > 10)
      errors.push(`${o.key}: decimales entre 0 y 10`);
    try {
      const ast = parseFormula(o.formula);
      for (const v of formulaVariables(ast))
        if (!known.has(v))
          errors.push(`${o.key}: «${v}» no es un dato de entrada ni un resultado anterior`);
    } catch (e) {
      errors.push(`${o.key}: ${(e as Error).message}`);
    }
    known.add(o.key);
  }
  return errors;
}

/**
 * Calcula los resultados a partir de los datos registrados. Devuelve valores redondeados según la
 * definición y la traza completa (valor sin redondear y redondeado) para la trazabilidad del ensayo.
 */
export function calculate(def: CalculationDef, inputs: Record<string, string | null | undefined>) {
  const errors = validateDefinition(def);
  if (errors.length) throw new FormulaError(`Definición inválida: ${errors.join('; ')}`);
  const vars: Record<string, InstanceType<typeof Dec>> = {};
  const inputErrors: string[] = [];
  for (const i of def.inputs) {
    const raw = inputs[i.key];
    if (raw === undefined || raw === null || raw === '') {
      if (i.required !== false) inputErrors.push(`Falta «${i.label}»`);
      continue;
    }
    if (!/^-?\d+(\.\d+)?$/.test(String(raw).trim())) {
      inputErrors.push(`«${i.label}» debe ser numérico (use punto decimal)`);
      continue;
    }
    const v = new Dec(String(raw).trim());
    if (i.min != null && i.min !== '' && v.lt(i.min))
      inputErrors.push(`«${i.label}» bajo el mínimo admisible (${i.min})`);
    if (i.max != null && i.max !== '' && v.gt(i.max))
      inputErrors.push(`«${i.label}» sobre el máximo admisible (${i.max})`);
    vars[i.key] = v;
  }
  if (inputErrors.length) throw new FormulaError(inputErrors.join('; '));
  const trace: TraceStep[] = [];
  const results: Record<string, string> = {};
  for (const o of def.outputs) {
    const ast: Node = parseFormula(o.formula);
    const raw = evaluateNode(ast, vars);
    if (!raw.isFinite()) throw new FormulaError(`${o.label}: resultado no finito`);
    const rounded = raw.toDecimalPlaces(
      o.decimals,
      o.rounding === 'HALF_EVEN' ? Dec.ROUND_HALF_EVEN : Dec.ROUND_HALF_UP,
    );
    // Las salidas siguientes usan el valor sin redondear (evita arrastre de redondeo).
    vars[o.key] = raw;
    results[o.key] = rounded.toFixed(o.decimals);
    trace.push({
      key: o.key,
      formula: o.formula,
      raw: raw.toSignificantDigits(20).toString(),
      value: results[o.key],
    });
  }
  return { results, trace };
}
