import { computeTotals, roundClp } from './pricing';
import { Prisma } from '../../generated/prisma/client';

describe('Cálculo de totales CLP', () => {
  it('calcula neto, IVA 19 % y total con redondeo a peso', () => {
    const t = computeTotals([
      { quantity: 3, unitPrice: 25_000 },
      { quantity: '1.5', unitPrice: 10_001, discountPct: 10 },
    ]);
    // 75.000 + round(1.5 × 10.001 = 15.001,5 → 15.002) = 90.002 bruto
    expect(t.subtotal.toString()).toBe('90002');
    // línea 2 con 10 %: 15.001,5 × 0,9 = 13.501,35 → 13.501
    expect(t.lines[1].lineTotal.toString()).toBe('13501');
    expect(t.net.toString()).toBe('88501');
    expect(t.discountTotal.toString()).toBe('1501');
    expect(t.tax.toString()).toBe('16815'); // 88.501 × 0,19 = 16.815,19
    expect(t.total.toString()).toBe('105316');
  });
  it('no acumula errores de punto flotante', () => {
    const t = computeTotals(Array.from({ length: 10 }, () => ({ quantity: '0.1', unitPrice: 3 })));
    expect(t.net.toString()).toBe('0'); // cada línea 0,3 → 0
    const t2 = computeTotals([{ quantity: '0.7', unitPrice: 100_000 }]);
    expect(t2.net.toString()).toBe('70000');
  });
  it('documento exento: IVA 0', () => {
    expect(computeTotals([{ quantity: 1, unitPrice: 1000 }], '0').total.toString()).toBe('1000');
  });
  it('rechaza datos inválidos', () => {
    expect(() => computeTotals([{ quantity: 0, unitPrice: 1 }])).toThrow();
    expect(() => computeTotals([{ quantity: 1, unitPrice: '10.5' }])).toThrow();
    expect(() => computeTotals([{ quantity: 1, unitPrice: 10, discountPct: 101 }])).toThrow();
  });
  it('redondeo mitad hacia arriba', () => {
    expect(roundClp(new Prisma.Decimal('10.5')).toString()).toBe('11');
    expect(roundClp(new Prisma.Decimal('10.49')).toString()).toBe('10');
  });
});
