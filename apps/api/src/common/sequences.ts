import type { Tx } from './prisma/prisma.service';

/** Año calendario en hora de Chile (los folios se reinician cada 1 de enero, hora local). */
export function chileYear(date = new Date()): number {
  return Number(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric' }).format(
      date,
    ),
  );
}

/**
 * Obtiene el siguiente correlativo de forma atómica dentro de la transacción
 * (INSERT … ON CONFLICT DO UPDATE bloquea la fila hasta el commit: no hay folios duplicados).
 * Formato: ATY-<CLAVE>-<AAAA>-<NNNN>
 */
export async function nextFolio(
  tx: Tx,
  key: 'OT' | 'COT' | 'OB' | 'COB',
  date = new Date(),
): Promise<string> {
  const year = chileYear(date);
  const rows = await tx.$queryRaw<{ last: number }[]>`
    INSERT INTO document_sequences (key, year, last) VALUES (${key}, ${year}, 1)
    ON CONFLICT (key, year) DO UPDATE SET last = document_sequences.last + 1
    RETURNING last`;
  return `ATY-${key}-${year}-${String(rows[0].last).padStart(4, '0')}`;
}
