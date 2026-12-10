import { describe, expect, it } from 'vitest';
import { checkPassword } from './password';
import { formatCLP, formatDate, formatDateTime } from './format';

describe('Política de contraseñas', () => {
  it('acepta contraseña robusta', () => {
    expect(checkPassword('Laboratorio#2026').valid).toBe(true);
  });
  it('rechaza contraseñas débiles con mensajes en español', () => {
    const r = checkPassword('corta');
    expect(r.valid).toBe(false);
    expect(r.errors).toContain('Debe tener al menos 12 caracteres');
    expect(checkPassword('sinmayusculas#2026').valid).toBe(false);
    expect(checkPassword('SinSimbolos2026x').valid).toBe(false);
  });
  it('rechaza contraseña que contiene el correo', () => {
    expect(checkPassword('Jperez#Segura2026', { email: 'jperez@atylab.cl' }).valid).toBe(false);
  });
});

describe('Formatos Chile', () => {
  it('formatea fechas DD-MM-AAAA en hora de Santiago', () => {
    // 2026-01-15T02:30Z corresponde al 14-01-2026 23:30 en Chile (UTC-3 en verano)
    expect(formatDate('2026-01-15T02:30:00Z')).toBe('14-01-2026');
    expect(formatDateTime('2026-01-15T02:30:00Z')).toBe('14-01-2026 23:30');
  });
  it('formatea montos CLP', () => {
    expect(formatCLP(1234567).replace(/\s/g, '')).toBe('$1.234.567');
  });
});
