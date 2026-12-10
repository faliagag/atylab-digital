import { describe, expect, it } from 'vitest';
import {
  calculate,
  FormulaError,
  parseFormula,
  validateDefinition,
  type CalculationDef,
} from './index';

describe('analizador de fórmulas', () => {
  it('respeta precedencia y asociatividad', () => {
    const r = calculate(
      {
        inputs: [{ key: 'a', label: 'a' }],
        outputs: [{ key: 'x', label: 'x', formula: '2 + 3 * a ^ 2 ^ 1 - -1', decimals: 0 }],
      },
      { a: '2' },
    );
    expect(r.results.x).toBe('15');
  });
  it('rechaza código y funciones no permitidas', () => {
    expect(() => parseFormula('process.exit(1)')).toThrow(FormulaError);
    expect(() => parseFormula('eval(1)')).toThrow(/no permitida/);
    expect(() => parseFormula('a; b')).toThrow(/no permitido/);
    expect(() => parseFormula('(1 + 2')).toThrow(/Se esperaba/);
  });
  it('aritmética decimal exacta (sin errores de punto flotante)', () => {
    const r = calculate(
      {
        inputs: [
          { key: 'a', label: 'a' },
          { key: 'b', label: 'b' },
        ],
        outputs: [{ key: 's', label: 's', formula: 'a + b', decimals: 2 }],
      },
      { a: '0.1', b: '0.2' },
    );
    expect(r.results.s).toBe('0.30');
    expect(r.trace[0].raw).toBe('0.3');
  });
  it('redondeo configurable y sin arrastre en cálculos encadenados', () => {
    const def: CalculationDef = {
      inputs: [{ key: 'v', label: 'v' }],
      outputs: [
        { key: 'm', label: 'm', formula: 'v / 3', decimals: 1, reported: false },
        { key: 'r', label: 'r', formula: 'm * 3', decimals: 2 },
        { key: 'e', label: 'e', formula: 'v', decimals: 0, rounding: 'HALF_EVEN' },
      ],
    };
    const r = calculate(def, { v: '2.5' });
    expect(r.results.m).toBe('0.8');
    expect(r.results.r).toBe('2.50');
    expect(r.results.e).toBe('2');
  });
  it('funciones estadísticas y de redondeo', () => {
    const r = calculate(
      {
        inputs: ['a', 'b', 'c'].map((k) => ({ key: k, label: k })),
        outputs: [
          {
            key: 'p',
            label: 'p',
            formula: 'round(avg(a, b, c), 1) + max(a, b) - min(b, c) + sqrt(abs(-16))',
            decimals: 1,
          },
        ],
      },
      { a: '10', b: '11', c: '12.5' },
    );
    expect(r.results.p).toBe('15.2');
  });
  it('errores de cálculo y de captura en español', () => {
    const def: CalculationDef = {
      inputs: [
        { key: 'a', label: 'Masa', min: '0', max: '100' },
        { key: 'b', label: 'Área' },
      ],
      outputs: [{ key: 'x', label: 'x', formula: 'a / b', decimals: 2 }],
    };
    expect(() => calculate(def, { a: '5', b: '0' })).toThrow('División por cero');
    expect(() => calculate(def, { a: '150', b: '1' })).toThrow(/sobre el máximo/);
    expect(() => calculate(def, { a: '5' })).toThrow(/Falta «Área»/);
    expect(() => calculate(def, { a: '5,2', b: '1' })).toThrow(/punto decimal/);
  });
  it('valida la definición: referencias desconocidas, orden y duplicados', () => {
    expect(
      validateDefinition({
        inputs: [{ key: 'a', label: 'a' }],
        outputs: [
          { key: 'x', label: 'x', formula: 'a + y', decimals: 2 },
          { key: 'y', label: 'y', formula: 'a', decimals: 2 },
        ],
      }),
    ).toEqual(['x: «y» no es un dato de entrada ni un resultado anterior']);
    expect(
      validateDefinition({
        inputs: [
          { key: 'a', label: 'a' },
          { key: 'a', label: 'a' },
        ],
        outputs: [{ key: '1x', label: 'x', formula: 'a', decimals: 11 }],
      }).length,
    ).toBe(3);
  });
});
