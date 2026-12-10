import { ForbiddenException } from '@nestjs/common';
import { hasPermission } from '@atylab/permissions';
import { Prisma } from '../../generated/prisma/client';
import type { Tx } from '../../common/prisma/prisma.service';
import type { AuthUser } from '../../common/http/request-context';
import { BusinessError } from '../../common/http/errors';
import { computeTotals, IVA_CHILE } from '../commercial/pricing';
import { currentPrice } from '../services/services.controller';
import type { LineDto } from './quotations.dto';

/** Descuento máximo que puede aplicar un usuario sin permiso de aprobación comercial. */
export async function maxDiscountWithoutApproval(tx: Tx): Promise<number> {
  const s = await tx.systemSetting.findUnique({ where: { key: 'comercial' } });
  const v = (s?.value as { descuentoMaximoSinAprobacion?: number } | null)
    ?.descuentoMaximoSinAprobacion;
  return typeof v === 'number' ? v : 10;
}

export interface BuiltLine {
  position: number;
  serviceId: string | null;
  description: string;
  unit: string;
  quantity: Prisma.Decimal;
  unitPrice: Prisma.Decimal;
  discountPct: Prisma.Decimal;
  lineTotal: Prisma.Decimal;
}

/**
 * Resuelve las líneas contra el catálogo (precio vigente) y aplica las reglas de autorización:
 * descuentos sobre el máximo permitido o precios distintos del catálogo requieren comercial:aprobar.
 */
export async function buildLines(tx: Tx, items: LineDto[], actor: AuthUser, taxExempt = false) {
  const canApprove = hasPermission(actor.grants, 'comercial:aprobar', 'global');
  const maxDiscount = await maxDiscountWithoutApproval(tx);
  const resolved: Omit<BuiltLine, 'lineTotal'>[] = [];
  for (const [i, item] of items.entries()) {
    let description = item.description;
    let unit = item.unit;
    let unitPrice = item.unitPrice;
    if (item.serviceId) {
      const svc = await tx.serviceCatalog.findUnique({ where: { id: item.serviceId } });
      if (!svc || svc.status !== 'ACTIVO')
        throw new BusinessError(
          'SERVICIO_INVALIDO',
          `Ítem ${i + 1}: servicio inexistente o inactivo`,
        );
      const price = await currentPrice(tx, svc.id);
      if (!price && unitPrice === undefined)
        throw new BusinessError(
          'SERVICIO_SIN_PRECIO',
          `Ítem ${i + 1}: el servicio ${svc.code} no tiene precio vigente`,
        );
      description ??= `${svc.code} — ${svc.name}`;
      unit ??= svc.unit;
      if (unitPrice === undefined) unitPrice = Number(price!.price);
      else if (price && !new Prisma.Decimal(unitPrice).eq(price.price) && !canApprove)
        throw new ForbiddenException(
          `Ítem ${i + 1}: modificar el precio de catálogo requiere autorización comercial`,
        );
    } else {
      if (!description || unitPrice === undefined)
        throw new BusinessError(
          'ITEM_INCOMPLETO',
          `Ítem ${i + 1}: indique servicio del catálogo, o descripción y precio`,
        );
      if (!canApprove)
        throw new ForbiddenException(
          `Ítem ${i + 1}: los ítems fuera del catálogo requieren autorización comercial`,
        );
    }
    const discountPct = new Prisma.Decimal(item.discountPct ?? 0);
    if (discountPct.gt(maxDiscount) && !canApprove)
      throw new ForbiddenException(
        `Ítem ${i + 1}: descuentos sobre ${maxDiscount} % requieren autorización comercial`,
      );
    resolved.push({
      position: i + 1,
      serviceId: item.serviceId ?? null,
      description: description!,
      unit: unit ?? 'unidad',
      quantity: new Prisma.Decimal(item.quantity),
      unitPrice: new Prisma.Decimal(unitPrice),
      discountPct,
    });
  }
  let totals;
  try {
    totals = computeTotals(
      resolved.map((l) => ({
        quantity: l.quantity.toString(),
        unitPrice: l.unitPrice.toString(),
        discountPct: l.discountPct.toString(),
      })),
      taxExempt ? '0' : IVA_CHILE,
    );
  } catch (e) {
    throw new BusinessError('MONTOS_INVALIDOS', (e as Error).message);
  }
  const lines: BuiltLine[] = resolved.map((l, i) => ({
    ...l,
    lineTotal: totals.lines[i].lineTotal,
  }));
  return { lines, totals };
}
