import { agingBucket } from './aging';

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe('antigüedad de cuentas por cobrar', () => {
  it('clasifica por días de vencimiento', () => {
    const today = d('2026-12-10');
    expect(agingBucket(null, today)).toBe('vigente');
    expect(agingBucket(d('2026-12-10'), today)).toBe('vigente');
    expect(agingBucket(d('2026-12-09'), today)).toBe('d1_30');
    expect(agingBucket(d('2026-11-10'), today)).toBe('d1_30');
    expect(agingBucket(d('2026-11-09'), today)).toBe('d31_60');
    expect(agingBucket(d('2026-09-11'), today)).toBe('d61_90');
    expect(agingBucket(d('2026-09-10'), today)).toBe('d90_mas');
  });
});
