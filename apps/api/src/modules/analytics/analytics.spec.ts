import { describe, expect, it } from 'vitest';
import { monthsBetween, percentile } from './analytics.service';

describe('Indicadores: utilidades', () => {
  it('meses entre dos fechas, cruzando el año', () => {
    expect(monthsBetween('2026-11-15', '2027-02-01')).toEqual([
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
    ]);
    expect(monthsBetween('2026-05-01', '2026-05-31')).toEqual(['2026-05']);
  });
  it('percentiles con interpolación', () => {
    expect(percentile([], 0.5)).toBeNull();
    expect(percentile([4], 0.9)).toBe(4);
    expect(percentile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.9)).toBe(9.1);
  });
});
