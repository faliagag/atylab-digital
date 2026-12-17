import type { Tx } from './prisma/prisma.service';

/** Año calendario en hora de Chile (los folios se reinician cada 1 de enero, hora local). */
export function chileYear(date = new Date()): number {
  return Number(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric' }).format(
      date,
    ),
  );
}

export type FolioKey =
  | 'OT'
  | 'COT'
  | 'OB'
  | 'COB'
  | 'M'
  | 'E'
  | 'INF'
  | 'NC'
  | 'AC'
  | 'QJ'
  | 'RG'
  | 'AUD'
  | 'RD'
  | 'SOL';
/** Muestras y ensayos usan 5 dígitos (mayor volumen anual). */
const WIDTH: Partial<Record<FolioKey, number>> = { M: 5, E: 5, INF: 5 };

/**
 * Obtiene el siguiente correlativo de forma atómica dentro de la transacción
 * (INSERT … ON CONFLICT DO UPDATE bloquea la fila hasta el commit: no hay folios duplicados).
 * Formato: ATY-<CLAVE>-<AAAA>-<NNNN>
 */
export async function nextFolio(tx: Tx, key: FolioKey, date = new Date()): Promise<string> {
  const year = chileYear(date);
  const rows = await tx.$queryRaw<{ last: number }[]>`
    INSERT INTO document_sequences (key, year, last) VALUES (${key}, ${year}, 1)
    ON CONFLICT (key, year) DO UPDATE SET last = document_sequences.last + 1
    RETURNING last`;
  return `ATY-${key}-${year}-${String(rows[0].last).padStart(WIDTH[key] ?? 4, '0')}`;
}
