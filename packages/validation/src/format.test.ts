import { describe, expect, it } from 'vitest';
import { formatCLP, formatDate, formatDay } from './format';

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
