import { describe, expect, it } from 'vitest';
import { computeRutDv, formatRut, isValidRut, normalizeRut } from './rut';

describe('RUT chileno', () => {
  it('calcula dígito verificador', () => {
    expect(computeRutDv('12345678')).toBe('5');
    expect(computeRutDv('11111111')).toBe('1');
    expect(computeRutDv('76086428')).toBe('5');
    expect(computeRutDv('10000013')).toBe('K');
    expect(computeRutDv('6')).toBe('K');
  });
  it('acepta RUT válidos en distintos formatos', () => {
    expect(isValidRut('12.345.678-5')).toBe(true);
    expect(isValidRut('12345678-5')).toBe(true);
    expect(isValidRut('123456785')).toBe(true);
    expect(isValidRut('10.000.013-k')).toBe(true);
    expect(isValidRut('76.086.428-5')).toBe(true);
  });
  it('rechaza RUT inválidos', () => {
    expect(isValidRut('12.345.678-9')).toBe(false);
    expect(isValidRut('')).toBe(false);
    expect(isValidRut(null)).toBe(false);
    expect(isValidRut('abc')).toBe(false);
    expect(isValidRut('12.345.678-5; DROP TABLE')).toBe(false);
    expect(isValidRut('1234567890-1')).toBe(false);
  });
  it('normaliza y formatea', () => {
    expect(normalizeRut('12.345.678-5')).toBe('12345678-5');
    expect(normalizeRut('10000013k')).toBe('10000013-K');
    expect(formatRut('123456785')).toBe('12.345.678-5');
    expect(() => normalizeRut('11.111.111-2')).toThrow();
  });
});
