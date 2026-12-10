import { describe, expect, it } from 'vitest';
import { formatCLP, formatDate, formatDay, formatDecimal } from './format';

describe('formatos Chile', () => {
  it('fecha calendario sin desplazamiento de zona horaria', () => {
    expect(formatDay('2026-12-10T00:00:00.000Z')).toBe('10-12-2026');
    expect(formatDay('2027-01-01')).toBe('01-01-2027');
    expect(formatDay(null)).toBe('');
  });
  it('fecha con hora de Chile', () => {
    expect(formatDate('2026-12-10T02:00:00.000Z')).toBe('09-12-2026');
  });
  it('pesos chilenos sin decimales', () => {
    expect(formatCLP(1234567).replace(/\s/g, '')).toBe('$1.234.567');
  });
});

describe('formatDecimal', () => {
  it('usa coma decimal y punto de miles sin perder dígitos', () => {
    expect(formatDecimal('25.4')).toBe('25,4');
    expect(formatDecimal('1234567.0012345678901234')).toBe('1.234.567,0012345678901234');
    expect(formatDecimal('-0.5')).toBe('−0,5');
    expect(formatDecimal('450')).toBe('450');
    expect(formatDecimal(null)).toBe('—');
    expect(formatDecimal('25.4', 2)).toBe('25,40');
    expect(formatDecimal('25.4000000000', 1)).toBe('25,4');
    expect(formatDecimal('30', 1)).toBe('30,0');
  });
});
