import { createHash } from 'node:crypto';

export const GENESIS_HASH = '0'.repeat(64);

/** Serialización JSON canónica (claves ordenadas) para que el hash sea estable tras pasar por JSONB. */
export function canonicalJson(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (typeof value === 'bigint') return JSON.stringify(value.toString());
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

export interface HashableAuditEntry {
  id: string;
  occurredAt: Date;
  userId: string | null;
  ip: string | null;
  module: string;
  action: string;
  entity: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  reason: string | null;
  result: string;
  correlationId: string | null;
}

export function computeAuditHash(prevHash: string, e: HashableAuditEntry): string {
  const payload = canonicalJson({
    id: e.id,
    occurredAt: e.occurredAt.toISOString(),
    userId: e.userId,
    ip: e.ip,
    module: e.module,
    action: e.action,
    entity: e.entity,
    entityId: e.entityId,
    before: e.before ?? null,
    after: e.after ?? null,
    reason: e.reason,
    result: e.result,
    correlationId: e.correlationId,
  });
  return createHash('sha256').update(`${prevHash}|${payload}`).digest('hex');
}

const SENSITIVE_KEYS = new Set([
  'passwordHash',
  'mfaSecretEnc',
  'mfaPendingSecretEnc',
  'refreshTokenHash',
  'codeHash',
  'password',
  'newPassword',
  'currentPassword',
]);

/** Prepara una instantánea para la bitácora: elimina secretos y normaliza tipos (Date, BigInt, Decimal). */
export function snapshot(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  return JSON.parse(
    JSON.stringify(value, (key, v) => {
      if (SENSITIVE_KEYS.has(key)) return v == null ? v : '[PROTEGIDO]';
      if (typeof v === 'bigint') return v.toString();
      return v;
    }),
  );
}
