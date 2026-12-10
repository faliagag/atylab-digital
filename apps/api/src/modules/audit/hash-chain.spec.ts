import { canonicalJson, computeAuditHash, GENESIS_HASH, snapshot } from './hash-chain';

const base = {
  id: '6a1e8f0e-6d0f-4d38-9d2b-0d7a7d1f0001',
  occurredAt: new Date('2026-12-10T12:00:00.123Z'),
  userId: null,
  ip: '10.0.0.1',
  module: 'usuarios',
  action: 'crear',
  entity: 'User',
  entityId: 'x',
  before: null,
  after: { b: 1, a: { d: 2, c: 3 } },
  reason: null,
  result: 'EXITO',
  correlationId: 'abc12345',
};

describe('Cadena de hash de la bitácora', () => {
  it('la serialización canónica no depende del orden de las claves', () => {
    expect(canonicalJson({ b: 1, a: 2 })).toBe(canonicalJson({ a: 2, b: 1 }));
  });
  it('el hash es determinista y depende del hash anterior', () => {
    const h1 = computeAuditHash(GENESIS_HASH, base);
    expect(computeAuditHash(GENESIS_HASH, { ...base, after: { a: { c: 3, d: 2 }, b: 1 } })).toBe(
      h1,
    );
    expect(computeAuditHash('f'.repeat(64), base)).not.toBe(h1);
  });
  it('cualquier alteración del contenido cambia el hash', () => {
    const h1 = computeAuditHash(GENESIS_HASH, base);
    expect(computeAuditHash(GENESIS_HASH, { ...base, action: 'editar' })).not.toBe(h1);
    expect(
      computeAuditHash(GENESIS_HASH, { ...base, after: { b: 2, a: { d: 2, c: 3 } } }),
    ).not.toBe(h1);
  });
  it('las instantáneas ocultan secretos', () => {
    const s = snapshot({
      email: 'a@b.cl',
      passwordHash: '$argon2id$...',
      mfaSecretEnc: null,
    }) as Record<string, unknown>;
    expect(s.passwordHash).toBe('[PROTEGIDO]');
    expect(s.mfaSecretEnc).toBeNull();
    expect(s.email).toBe('a@b.cl');
  });
});
