import { Prisma } from '../../generated/prisma/client';

const D = Prisma.Decimal;
type Dec = InstanceType<typeof Prisma.Decimal>;

/** IVA vigente en Chile (DL 825): 19 %. Parametrizable por documento (exento ⇒ 0). */
export const IVA_CHILE = new D('0.19');

export interface PricingLine {
  quantity: string | number;
  unitPrice: string | number; // CLP neto, entero
  discountPct?: string | number;
}

export interface PricedLine {
  quantity: Dec;
  unitPrice: Dec;
  discountPct: Dec;
  gross: Dec; // cantidad × precio, redondeado a peso
  lineTotal: Dec; // con descuento, redondeado a peso
}

export interface Totals {
  lines: PricedLine[];
  subtotal: Dec;
  discountTotal: Dec;
  net: Dec;
  taxRate: Dec;
  tax: Dec;
  total: Dec;
}

/** Redondeo a peso entero, mitad hacia arriba (CLP no usa decimales). */
export function roundClp(value: Dec): Dec {
  return value.toDecimalPlaces(0, D.ROUND_HALF_UP);
}

/**
 * Calcula totales en aritmética decimal exacta (nunca punto flotante):
 * cada línea se redondea a peso; IVA sobre el neto total, redondeado a peso.
 */
export function computeTotals(lines: PricingLine[], taxRate: Dec | string = IVA_CHILE): Totals {
  const rate = new D(taxRate);
  if (rate.isNegative() || rate.gt(1)) throw new Error('Tasa de impuesto inválida');
  const priced = lines.map((l) => {
    const quantity = new D(l.quantity);
    const unitPrice = new D(l.unitPrice);
    const discountPct = new D(l.discountPct ?? 0);
    if (quantity.lte(0)) throw new Error('La cantidad debe ser mayor que cero');
    if (unitPrice.isNegative() || !unitPrice.isInteger())
      throw new Error('El precio unitario debe ser un entero no negativo (CLP)');
    if (discountPct.isNegative() || discountPct.gt(100))
      throw new Error('El descuento debe estar entre 0 y 100 %');
    const gross = roundClp(quantity.mul(unitPrice));
    const lineTotal = roundClp(quantity.mul(unitPrice).mul(new D(100).minus(discountPct)).div(100));
    return { quantity, unitPrice, discountPct, gross, lineTotal };
  });
  const subtotal = priced.reduce((a, l) => a.plus(l.gross), new D(0));
  const net = priced.reduce((a, l) => a.plus(l.lineTotal), new D(0));
  const tax = roundClp(net.mul(rate));
  return {
    lines: priced,
    subtotal,
    discountTotal: subtotal.minus(net),
    net,
    taxRate: rate,
    tax,
    total: net.plus(tax),
  };
}
