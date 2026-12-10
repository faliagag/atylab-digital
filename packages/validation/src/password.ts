/**
 * Política de contraseñas de ATYLAB DIGITAL.
 * Basada en recomendaciones NIST SP 800-63B: longitud mínima y complejidad razonable,
 * sin rotación forzada periódica. Se exige mezcla de clases de caracteres por política interna.
 */
export const PASSWORD_POLICY = {
  minLength: 12,
  maxLength: 128,
  requireUppercase: true,
  requireLowercase: true,
  requireDigit: true,
  requireSymbol: true,
} as const;

export interface PasswordCheck {
  valid: boolean;
  errors: string[];
}

const COMMON_PASSWORDS = new Set([
  'password1234',
  'contraseña123',
  'atylab123456',
  'administrador',
  'qwertyuiop12',
  '123456789012',
]);

export function checkPassword(
  password: string,
  context: { email?: string; name?: string } = {},
): PasswordCheck {
  const errors: string[] = [];
  const p = PASSWORD_POLICY;
  if (password.length < p.minLength) errors.push(`Debe tener al menos ${p.minLength} caracteres`);
  if (password.length > p.maxLength) errors.push(`No puede superar ${p.maxLength} caracteres`);
  if (p.requireUppercase && !/[A-ZÁÉÍÓÚÑ]/.test(password))
    errors.push('Debe incluir una mayúscula');
  if (p.requireLowercase && !/[a-záéíóúñ]/.test(password))
    errors.push('Debe incluir una minúscula');
  if (p.requireDigit && !/\d/.test(password)) errors.push('Debe incluir un número');
  if (p.requireSymbol && !/[^A-Za-z0-9ÁÉÍÓÚÑáéíóúñ]/.test(password))
    errors.push('Debe incluir un símbolo');
  const lower = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lower)) errors.push('La contraseña es demasiado común');
  const local = context.email?.split('@')[0]?.toLowerCase();
  if (local && local.length >= 4 && lower.includes(local))
    errors.push('No debe contener su correo electrónico');
  return { valid: errors.length === 0, errors };
}
