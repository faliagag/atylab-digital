import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service';
import { BusinessError, ConcurrencyError } from '../../common/http/errors';
import { orderBy, paginate } from '../../common/http/pagination';
import { auditBase, type ActionContext } from '../../common/http/action-context';
import { nextFolio } from '../../common/sequences';
import { AuditService } from '../audit/audit.service';
import { computeTotals, IVA_CHILE } from '../commercial/pricing';
import { AGING_BUCKETS, agingBucket, type AgingBucket } from './aging';
import type {
  CancelInvoiceDto,
  CreateInvoiceDto,
  CreatePaymentDto,
  DteDto,
  InvoiceQueryDto,
  IssueInvoiceDto,
  PaymentQueryDto,
  UpdateInvoiceDto,
} from './finance.dto';

type InvStatus = 'BORRADOR' | 'EMITIDA' | 'PAGADA_PARCIAL' | 'PAGADA' | 'ANULADA';
const D = Prisma.Decimal;
const toDate = (v: string) => new Date(`${v.slice(0, 10)}T00:00:00Z`);
export const todayChile = () =>
  toDate(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date()));
const OPEN: InvStatus[] = ['EMITIDA', 'PAGADA_PARCIAL'];

const INVOICE_INCLUDE = {
  client: { select: { id: true, legalName: true, rut: true } },
  workOrder: { select: { id: true, folio: true, status: true } },
  items: { orderBy: { position: 'asc' } },
  allocations: {
    include: {
      payment: { select: { id: true, paidAt: true, method: true, reference: true, amount: true } },
    },
  },
} satisfies Prisma.InvoiceInclude;

@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ───────────── Documentos de cobro ─────────────

  async listInvoices(q: InvoiceQueryDto) {
    const where: Prisma.InvoiceWhereInput = {
      clientId: q.clientId,
      workOrderId: q.workOrderId,
      status: q.status,
      ...(q.q
        ? {
            OR: [
              { folio: { contains: q.q, mode: 'insensitive' } },
              { dteNumber: { contains: q.q } },
              { client: { legalName: { contains: q.q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.invoice.findMany({
        where,
        orderBy: orderBy(q.sort, ['folio', 'createdAt', 'issueDate', 'dueDate', 'total'] as const, {
          createdAt: 'desc',
        }),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          client: { select: { id: true, legalName: true } },
          workOrder: { select: { id: true, folio: true } },
        },
      }),
      this.prisma.invoice.count({ where }),
    ]);
    return paginate(rows, total, q);
  }

  async getInvoice(id: string) {
    const inv = await this.prisma.invoice.findUnique({ where: { id }, include: INVOICE_INCLUDE });
    if (!inv) throw new NotFoundException('Documento de cobro no encontrado');
    return inv;
  }

  private async resolveLines(
    tx: Tx,
    dto: {
      items?: { description: string; quantity: string; unitPrice: number }[];
      taxExempt?: boolean;
    },
    workOrderId: string | null,
  ) {
    let items = dto.items;
    if (!items?.length && workOrderId) {
      const woItems = await tx.workOrderItem.findMany({
        where: { workOrderId, status: { not: 'ANULADO' } },
        orderBy: { position: 'asc' },
      });
      items = woItems.map((i) => ({
        description: i.description,
        quantity: i.quantity.toString(),
        unitPrice: Number(i.unitPrice),
        lineTotal: i.lineTotal,
      }));
      // Se respeta el total de línea de la OT (incluye descuentos comerciales ya aplicados).
      const net = woItems.reduce((acc, i) => acc.add(i.lineTotal), new D(0));
      const rate = dto.taxExempt ? new D(0) : IVA_CHILE;
      const tax = net.mul(rate).toDecimalPlaces(0, D.ROUND_HALF_UP);
      if (!woItems.length)
        throw new BusinessError('SIN_ITEMS', 'La orden de trabajo no tiene ítems facturables');
      return {
        lines: woItems.map((i, idx) => ({
          position: idx + 1,
          description: i.description,
          quantity: i.quantity,
          unitPrice: i.unitPrice,
          lineTotal: i.lineTotal,
        })),
        net,
        taxRate: rate,
        tax,
        total: net.add(tax),
      };
    }
    if (!items?.length)
      throw new BusinessError(
        'SIN_ITEMS',
        'Agregue al menos un ítem o asocie una orden de trabajo',
      );
    const t = computeTotals(
      items.map((i) => ({ quantity: i.quantity, unitPrice: i.unitPrice })),
      dto.taxExempt ? '0' : IVA_CHILE,
    );
    return {
      lines: items.map((i, idx) => ({
        position: idx + 1,
        description: i.description,
        quantity: new D(i.quantity),
        unitPrice: new D(i.unitPrice),
        lineTotal: t.lines[idx].lineTotal,
      })),
      net: t.net,
      taxRate: t.taxRate,
      tax: t.tax,
      total: t.total,
    };
  }

  async createInvoice(dto: CreateInvoiceDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const client = await tx.client.findUnique({ where: { id: dto.clientId } });
      if (!client) throw new BusinessError('CLIENTE_INVALIDO', 'Cliente inexistente');
      if (dto.workOrderId) {
        const wo = await tx.workOrder.findUnique({ where: { id: dto.workOrderId } });
        if (!wo || wo.clientId !== dto.clientId)
          throw new BusinessError('OT_INVALIDA', 'La orden de trabajo no pertenece al cliente');
        if (
          wo.status === 'ANULADA' ||
          wo.status === 'BORRADOR' ||
          wo.status === 'PENDIENTE_APROBACION'
        )
          throw new BusinessError(
            'OT_NO_FACTURABLE',
            'La orden de trabajo debe estar aprobada para facturarse',
          );
      }
      const r = await this.resolveLines(tx, dto, dto.workOrderId ?? null);
      const folio = await nextFolio(tx, 'COB');
      const inv = await tx.invoice.create({
        data: {
          folio,
          clientId: dto.clientId,
          workOrderId: dto.workOrderId ?? null,
          dueDate: dto.dueDate ? toDate(dto.dueDate) : null,
          net: r.net,
          taxRate: r.taxRate,
          tax: r.tax,
          total: r.total,
          notes: dto.notes ?? null,
          createdById: ctx.actor.id,
          items: { create: r.lines },
        },
        include: INVOICE_INCLUDE,
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'finanzas',
          action: 'crear',
          entity: 'Invoice',
          entityId: inv.id,
          after: inv,
        },
        tx,
      );
      return inv;
    });
  }

  private async lockInvoice(tx: Tx, id: string, version: number, allowed: InvStatus[]) {
    await tx.$executeRaw`SELECT 1 FROM invoices WHERE id = ${id}::uuid FOR UPDATE`;
    const inv = await tx.invoice.findUnique({ where: { id } });
    if (!inv) throw new NotFoundException('Documento de cobro no encontrado');
    if (inv.version !== version) throw new ConcurrencyError();
    if (!allowed.includes(inv.status))
      throw new BusinessError(
        'ESTADO_INVALIDO',
        `Operación no permitida con el documento en estado ${inv.status}`,
      );
    return inv;
  }

  async updateInvoice(id: string, dto: UpdateInvoiceDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.lockInvoice(tx, id, dto.version, ['BORRADOR']);
      const r = await this.resolveLines(tx, dto, before.workOrderId);
      await tx.invoiceItem.deleteMany({ where: { invoiceId: id } });
      const after = await tx.invoice.update({
        where: { id },
        data: {
          dueDate: dto.dueDate ? toDate(dto.dueDate) : null,
          net: r.net,
          taxRate: r.taxRate,
          tax: r.tax,
          total: r.total,
          notes: dto.notes ?? null,
          version: { increment: 1 },
          items: { create: r.lines },
        },
        include: INVOICE_INCLUDE,
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'finanzas',
          action: 'editar',
          entity: 'Invoice',
          entityId: id,
          before,
          after,
        },
        tx,
      );
      return after;
    });
  }

  /** Emite el documento de cobro interno (queda en cuentas por cobrar). No es un DTE. */
  async issueInvoice(id: string, dto: IssueInvoiceDto, ctx: ActionContext) {
    if (dto.dueDate < dto.issueDate)
      throw new BusinessError(
        'FECHAS_INVALIDAS',
        'El vencimiento no puede ser anterior a la emisión',
      );
    return this.prisma.$transaction(async (tx) => {
      const before = await this.lockInvoice(tx, id, dto.version, ['BORRADOR']);
      const after = await tx.invoice.update({
        where: { id },
        data: {
          status: 'EMITIDA',
          issueDate: toDate(dto.issueDate),
          dueDate: toDate(dto.dueDate),
          version: { increment: 1 },
        },
        include: INVOICE_INCLUDE,
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'finanzas',
          action: 'emitir',
          entity: 'Invoice',
          entityId: id,
          before: { status: before.status },
          after: { status: after.status, issueDate: after.issueDate, dueDate: after.dueDate },
        },
        tx,
      );
      return after;
    });
  }

  async cancelInvoice(id: string, dto: CancelInvoiceDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.lockInvoice(tx, id, dto.version, [
        'BORRADOR',
        'EMITIDA',
        'PAGADA_PARCIAL',
        'PAGADA',
      ]);
      if (!before.paid.isZero())
        throw new BusinessError(
          'TIENE_PAGOS',
          'No se puede anular un documento con pagos aplicados',
        );
      const after = await tx.invoice.update({
        where: { id },
        data: { status: 'ANULADA', cancelReason: dto.reason, version: { increment: 1 } },
        include: INVOICE_INCLUDE,
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'finanzas',
          action: 'anular',
          entity: 'Invoice',
          entityId: id,
          before: { status: before.status },
          after: { status: 'ANULADA' },
          reason: dto.reason,
        },
        tx,
      );
      return after;
    });
  }

  /** Registra el folio de un DTE emitido fuera de la plataforma (SII o proveedor autorizado). */
  async registerDte(id: string, dto: DteDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.lockInvoice(tx, id, dto.version, [
        'EMITIDA',
        'PAGADA_PARCIAL',
        'PAGADA',
      ]);
      const dup = await tx.invoice.findFirst({
        where: { dteType: dto.dteType, dteNumber: dto.dteNumber, id: { not: id } },
      });
      if (dup)
        throw new BusinessError(
          'DTE_DUPLICADO',
          `El folio DTE ya está asociado a ${dup.folio}`,
          409,
        );
      const after = await tx.invoice.update({
        where: { id },
        data: { dteType: dto.dteType, dteNumber: dto.dteNumber, version: { increment: 1 } },
        include: INVOICE_INCLUDE,
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'finanzas',
          action: 'registrar_dte',
          entity: 'Invoice',
          entityId: id,
          before: { dteType: before.dteType, dteNumber: before.dteNumber },
          after: { dteType: dto.dteType, dteNumber: dto.dteNumber },
        },
        tx,
      );
      return after;
    });
  }

  // ───────────── Pagos ─────────────

  async listPayments(q: PaymentQueryDto) {
    const where: Prisma.PaymentWhereInput = {
      clientId: q.clientId,
      ...(q.q ? { reference: { contains: q.q, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.payment.findMany({
        where,
        orderBy: orderBy(q.sort, ['paidAt', 'amount', 'createdAt'] as const, { paidAt: 'desc' }),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          client: { select: { id: true, legalName: true } },
          allocations: { include: { invoice: { select: { id: true, folio: true } } } },
        },
      }),
      this.prisma.payment.count({ where }),
    ]);
    return paginate(rows, total, q);
  }

  /** Registra un pago y lo aplica a documentos abiertos del mismo cliente. El remanente queda como saldo a favor. */
  async createPayment(dto: CreatePaymentDto, ctx: ActionContext) {
    const allocated = dto.allocations.reduce((a, x) => a + x.amount, 0);
    if (allocated > dto.amount)
      throw new BusinessError(
        'APLICACION_EXCEDE_PAGO',
        'La suma aplicada supera el monto del pago',
      );
    const ids = dto.allocations.map((a) => a.invoiceId);
    if (new Set(ids).size !== ids.length)
      throw new BusinessError('APLICACION_DUPLICADA', 'Un documento aparece más de una vez');
    if (toDate(dto.paidAt) > todayChile())
      throw new BusinessError('FECHA_FUTURA', 'La fecha de pago no puede ser futura');
    return this.prisma.$transaction(async (tx) => {
      const client = await tx.client.findUnique({ where: { id: dto.clientId } });
      if (!client) throw new BusinessError('CLIENTE_INVALIDO', 'Cliente inexistente');
      // Bloqueo en orden estable para evitar interbloqueos entre pagos concurrentes.
      for (const invId of [...ids].sort())
        await tx.$executeRaw`SELECT 1 FROM invoices WHERE id = ${invId}::uuid FOR UPDATE`;
      const invoices = await tx.invoice.findMany({ where: { id: { in: ids } } });
      for (const a of dto.allocations) {
        const inv = invoices.find((i) => i.id === a.invoiceId);
        if (!inv || inv.clientId !== dto.clientId)
          throw new BusinessError('DOCUMENTO_INVALIDO', 'Documento inexistente o de otro cliente');
        if (!OPEN.includes(inv.status))
          throw new BusinessError(
            'DOCUMENTO_NO_ABIERTO',
            `El documento ${inv.folio} no está pendiente de pago`,
          );
        const balance = inv.total.sub(inv.paid);
        if (new D(a.amount).gt(balance))
          throw new BusinessError(
            'APLICACION_EXCEDE_SALDO',
            `El monto aplicado a ${inv.folio} supera su saldo (${balance.toString()})`,
          );
      }
      const payment = await tx.payment.create({
        data: {
          clientId: dto.clientId,
          paidAt: toDate(dto.paidAt),
          amount: dto.amount,
          method: dto.method,
          reference: dto.reference ?? null,
          notes: dto.notes ?? null,
          createdById: ctx.actor.id,
          allocations: {
            create: dto.allocations.map((a) => ({ invoiceId: a.invoiceId, amount: a.amount })),
          },
        },
        include: { allocations: true },
      });
      for (const a of dto.allocations) {
        const inv = invoices.find((i) => i.id === a.invoiceId)!;
        const paid = inv.paid.add(a.amount);
        await tx.invoice.update({
          where: { id: inv.id },
          data: {
            paid,
            status: paid.gte(inv.total) ? 'PAGADA' : 'PAGADA_PARCIAL',
            version: { increment: 1 },
          },
        });
      }
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'finanzas',
          action: 'registrar_pago',
          entity: 'Payment',
          entityId: payment.id,
          after: payment,
        },
        tx,
      );
      return payment;
    });
  }

  // ───────────── Cuentas por cobrar ─────────────

  async receivables() {
    const today = todayChile();
    const open = await this.prisma.invoice.findMany({
      where: { status: { in: OPEN } },
      select: {
        id: true,
        folio: true,
        clientId: true,
        dueDate: true,
        total: true,
        paid: true,
        client: { select: { legalName: true, rut: true } },
      },
      orderBy: { dueDate: 'asc' },
    });
    const zero = () =>
      Object.fromEntries(AGING_BUCKETS.map((b) => [b, new D(0)])) as Record<
        AgingBucket,
        Prisma.Decimal
      >;
    const totals = zero();
    const byClient = new Map<
      string,
      {
        clientId: string;
        legalName: string;
        rut: string;
        buckets: Record<AgingBucket, Prisma.Decimal>;
        balance: Prisma.Decimal;
        documents: number;
      }
    >();
    for (const inv of open) {
      const balance = inv.total.sub(inv.paid);
      const bucket = agingBucket(inv.dueDate, today);
      totals[bucket] = totals[bucket].add(balance);
      const row = byClient.get(inv.clientId) ?? {
        clientId: inv.clientId,
        legalName: inv.client.legalName,
        rut: inv.client.rut,
        buckets: zero(),
        balance: new D(0),
        documents: 0,
      };
      row.buckets[bucket] = row.buckets[bucket].add(balance);
      row.balance = row.balance.add(balance);
      row.documents += 1;
      byClient.set(inv.clientId, row);
    }
    const grand = Object.values(totals).reduce((a, b) => a.add(b), new D(0));
    return {
      asOf: today,
      totals: { ...totals, total: grand },
      clients: [...byClient.values()].sort((a, b) => b.balance.cmp(a.balance)),
    };
  }
}
