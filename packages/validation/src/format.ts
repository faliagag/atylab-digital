/** Utilidades de formato para Chile: DD-MM-AAAA, 24 horas, CLP, zona America/Santiago. */
export const TIME_ZONE = 'America/Santiago';
export const LOCALE = 'es-CL';

function parts(date: Date, opts: Intl.DateTimeFormatOptions) {
  const fmt = new Intl.DateTimeFormat(LOCALE, { timeZone: TIME_ZONE, ...opts });
  const out: Record<string, string> = {};
  for (const part of fmt.formatToParts(date)) out[part.type] = part.value;
  return out;
}

/** Fecha en formato DD-MM-AAAA según hora de Chile. */
export function formatDate(value: Date | string | null | undefined): string {
  if (!value) return '';
  const d = typeof value === 'string' ? new Date(value) : value;
  const p = parts(d, { day: '2-digit', month: '2-digit', year: 'numeric' });
  return `${p.day}-${p.month}-${p.year}`;
}

/** Fecha y hora en formato DD-MM-AAAA HH:mm (24 h) según hora de Chile. */
export function formatDateTime(value: Date | string | null | undefined): string {
  if (!value) return '';
  const d = typeof value === 'string' ? new Date(value) : value;
  const p = parts(d, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  return `${p.day}-${p.month}-${p.year} ${p.hour}:${p.minute}`;
}

/** Monto en pesos chilenos, sin decimales: $1.234.567 */
export function formatCLP(value: number | string | bigint): string {
  const n = typeof value === 'string' ? Number(value) : Number(value);
  return new Intl.NumberFormat(LOCALE, {
    style: 'currency',
    currency: 'CLP',
    maximumFractionDigits: 0,
  }).format(n);
}
