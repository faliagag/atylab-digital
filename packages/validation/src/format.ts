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

/**
 * Fecha calendario (columnas DATE, sin hora) en DD-MM-AAAA. Se interpreta en UTC para no
 * desplazar el día al convertir a hora de Chile.
 */
export function formatDay(value: Date | string | null | undefined): string {
  if (!value) return '';
  const s = typeof value === 'string' ? value : value.toISOString();
  const [y, m, d] = s.slice(0, 10).split('-');
  return `${d}-${m}-${y}`;
}

/** Fecha de hoy en Chile como AAAA-MM-DD (valor para inputs type=date). */
export function todayIso(offsetDays = 0): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(
    new Date(Date.now() + offsetDays * 86_400_000),
  );
}

/**
 * Número decimal exacto (recibido como texto desde la API) con formato chileno:
 * separador de miles "." y decimal ",". No pasa por float, así que no pierde dígitos.
 */
export function formatDecimal(
  value: string | number | null | undefined,
  decimals?: number,
): string {
  if (value === null || value === undefined || value === '') return '—';
  const s = String(value).trim();
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) return s;
  const [, sign, int] = m;
  let frac = m[3] ?? '';
  if (decimals !== undefined) {
    // Completa con ceros; sólo recorta ceros sobrantes (nunca dígitos significativos).
    frac = frac.padEnd(decimals, '0');
    while (frac.length > decimals && frac.endsWith('0')) frac = frac.slice(0, -1);
  }
  const grouped = int!.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign === '-' ? '−' : ''}${grouped}${frac ? `,${frac}` : ''}`;
}
