import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service';
import { computeAuditHash, GENESIS_HASH, snapshot } from './hash-chain';

export interface AuditEntryInput {
  userId?: string | null;
  ip?: string | null;
  module: string;
  action: string;
  entity: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
  result?: 'EXITO' | 'FALLIDO' | 'DENEGADO';
  correlationId?: string | null;
}

/** Clave del bloqueo consultivo que serializa la escritura de la cadena de hash. */
const AUDIT_LOCK_KEY = 1_739_017_025;

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Registra un evento en la bitácora encadenada. Si se entrega `tx`, el registro forma parte de
   * la misma transacción que la operación auditada (ambos se confirman o se revierten juntos).
   */
  async record(input: AuditEntryInput, tx?: Tx): Promise<void> {
    if (tx) return this.write(tx, input);
    await this.prisma.$transaction((t) => this.write(t, input));
  }

  private async write(tx: Tx, input: AuditEntryInput): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${AUDIT_LOCK_KEY})`;
    const last = await tx.auditLog.findFirst({
      orderBy: { sequence: 'desc' },
      select: { hash: true },
    });
    const prevHash = last?.hash ?? GENESIS_HASH;
    const entry = {
      id: randomUUID(),
      occurredAt: new Date(),
      userId: input.userId ?? null,
      ip: input.ip?.slice(0, 64) ?? null,
      module: input.module,
      action: input.action,
      entity: input.entity,
      entityId: input.entityId ?? null,
      before: snapshot(input.before),
      after: snapshot(input.after),
      reason: input.reason ?? null,
      result: input.result ?? 'EXITO',
      correlationId: input.correlationId ?? null,
    };
    const hash = computeAuditHash(prevHash, entry);
    await tx.auditLog.create({
      data: {
        ...entry,
        before: entry.before === null ? Prisma.DbNull : (entry.before as Prisma.InputJsonValue),
        after: entry.after === null ? Prisma.DbNull : (entry.after as Prisma.InputJsonValue),
        prevHash,
        hash,
      },
    });
  }

  /**
   * Verifica la integridad de toda la cadena. Detecta registros alterados, eliminados o insertados
   * fuera de la aplicación. Recorre por lotes para no cargar toda la tabla en memoria.
   */
  async verifyChain(): Promise<{
    valid: boolean;
    checked: number;
    firstInvalidSequence?: string;
    reason?: string;
  }> {
    let prevHash = GENESIS_HASH;
    let checked = 0;
    let cursor: bigint | undefined;
    for (;;) {
      const batch = await this.prisma.auditLog.findMany({
        where: cursor !== undefined ? { sequence: { gt: cursor } } : undefined,
        orderBy: { sequence: 'asc' },
        take: 1000,
      });
      if (batch.length === 0) break;
      for (const row of batch) {
        if (row.prevHash !== prevHash)
          return {
            valid: false,
            checked,
            firstInvalidSequence: row.sequence.toString(),
            reason: 'Cadena interrumpida (registro faltante o reordenado)',
          };
        const expected = computeAuditHash(prevHash, { ...row, result: row.result });
        if (expected !== row.hash)
          return {
            valid: false,
            checked,
            firstInvalidSequence: row.sequence.toString(),
            reason: 'Contenido alterado',
          };
        prevHash = row.hash;
        checked++;
      }
      cursor = batch[batch.length - 1].sequence;
    }
    return { valid: true, checked };
  }
}
