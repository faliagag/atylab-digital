/**
 * Validación de RUT chileno (Rol Único Tributario) mediante algoritmo módulo 11.
 * Acepta formatos con o sin puntos y con guion: "12.345.678-5", "12345678-5", "123456785".
 */

export function cleanRut(rut: string): string {
  return rut.replace(/[^0-9kK]/g, '').toUpperCase();
}

export function computeRutDv(body: string): string {
  if (!/^\d+$/.test(body)) throw new Error('El cuerpo del RUT debe contener solo dígitos');
  let sum = 0;
  let multiplier = 2;
  for (let i = body.length - 1; i >= 0; i--) {
    sum += Number(body[i]) * multiplier;
    multiplier = multiplier === 7 ? 2 : multiplier + 1;
  }
  const remainder = 11 - (sum % 11);
  if (remainder === 11) return '0';
  if (remainder === 10) return 'K';
  return String(remainder);
}

export function isValidRut(rut: string | null | undefined): boolean {
  if (!rut) return false;
  // Rechazar caracteres no permitidos antes de limpiar
  if (!/^[0-9.\-kK\s]+$/.test(rut)) return false;
  const clean = cleanRut(rut);
  if (clean.length < 2 || clean.length > 9) return false;
  const body = clean.slice(0, -1);
  const dv = clean.slice(-1);
  if (!/^\d+$/.test(body)) return false;
  if (Number(body) < 1_000_000 && body.length < 7) return false;
  return computeRutDv(body) === dv;
}

/** Normaliza a formato canónico de almacenamiento: "12345678-5" */
export function normalizeRut(rut: string): string {
  if (!isValidRut(rut)) throw new Error('RUT inválido');
  const clean = cleanRut(rut);
  return `${clean.slice(0, -1)}-${clean.slice(-1)}`;
}

/** Formato de presentación: "12.345.678-5" */
export function formatRut(rut: string): string {
  const clean = cleanRut(rut);
  if (clean.length < 2) return rut;
  const body = clean.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${body}-${clean.slice(-1)}`;
}
