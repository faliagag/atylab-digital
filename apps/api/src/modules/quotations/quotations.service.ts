import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service';
import { BusinessError, ConcurrencyError } from '../../common/http/errors';
import { orderBy, paginate } from '../../common/http/pagination';
import { auditBase, type ActionContext } from '../../common/http/action-context';
import { nextFolio } from '../../common/sequences';
import { AuditService } from '../audit/audit.service';
import { buildLines } from './line-builder';
import type {
  ConvertDto,
  CreateQuotationDto,
  DecisionDto,
  QuotationBodyDto,
  QuotationQueryDto,
  ReasonVersionDto,
  UpdateQuotationDto,
} from './quotations.dto';

type QStatus = 'BORRADOR' | 'ENVIADA' | 'APROBADA' | 'RECHAZADA' | 'ANULADA' | 'CONVERTIDA';

const toDate = (v?: string | null) => (v ? new Date(`${v.slice(0, 10)}T00:00:00Z`) : null);
const todayChile = () =>
  new Date(
    `${new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date())}T00:00:00Z`,
  );

const DETAIL_INCLUDE = {
  client: { select: { id: true, legalName: true, rut: true } },
  project: { select: { id: true, code: true, name: true } },
  contact: { select: { id: true, fullName: true, email: true } },
  createdBy: { select: { id: true, fullName: true } },
  workOrder: { select: { id: true, folio: true, status: true } },
  versions: { orderBy: { number: 'desc' }, include: { items: { orderBy: { position: 'asc' } } } },
} satisfies Prisma.QuotationInclude;

@Injectable()
export class QuotationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Con alcance "propio" sólo se ven las cotizaciones creadas por el usuario. */
  private scopeWhere(ctx: ActionContext): Prisma.QuotationWhereInput {
    return ctx.scope === 'propio' ? { createdById: ctx.actor.id } : {};
  }

  async list(q: QuotationQueryDto, ctx: ActionContext) {
    const where: Prisma.QuotationWhereInput = {
      ...this.scopeWhere(ctx),
      clientId: q.clientId,
      projectId: q.projectId,
      status: q.status,
      ...(q.q
        ? {
            OR: [
              { folio: { contains: q.q, mode: 'insensitive' } },
              { client: { legalName: { contains: q.q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.quotation.findMany({
        where,
        orderBy: orderBy(q.sort, ['folio', 'createdAt', 'validUntil', 'status'] as const, {
          createdAt: 'desc',
        }),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          client: { select: { id: true, legalName: true } },
          project: { select: { id: true, code: true, name: true } },
        },
      }),
      this.prisma.quotation.count({ where }),
    ]);
    // Totales de la versión vigente
    const versions = await this.prisma.quotationVersion.findMany({
      where: { OR: rows.map((r) => ({ quotationId: r.id, number: r.currentVersion })) },
      select: { quotationId: true, net: true, total: true },
    });
    const byId = new Map(versions.map((v) => [v.quotationId, v]));
    return paginate(
      rows.map((r) => ({
        ...r,
        net: byId.get(r.id)?.net ?? null,
        total: byId.get(r.id)?.total ?? null,
      })),
      total,
      q,
    );
  }

  async get(id: string, ctx: ActionContext) {
    const qt = await this.prisma.quotation.findFirst({
      where: { id, ...this.scopeWhere(ctx) },
      include: DETAIL_INCLUDE,
    });
    if (!qt) throw new NotFoundException('Cotización no encontrada');
    return qt;
  }

  private async validateRefs(tx: Tx, clientId: string, dto: QuotationBodyDto) {
    if (dto.projectId) {
      const p = await tx.project.findUnique({ where: { id: dto.projectId } });
      if (!p || p.clientId !== clientId)
        throw new BusinessError('OBRA_INVALIDA', 'La obra no pertenece al cliente');
    }
    if (dto.contactId) {
      const c = await tx.clientContact.findUnique({ where: { id: dto.contactId } });
      if (!c || c.clientId !== clientId || !c.active)
        throw new BusinessError(
          'CONTACTO_INVALIDO',
          'El contacto no pertenece al cliente o está inactivo',
        );
    }
    if (toDate(dto.validUntil)! < todayChile())
      throw new BusinessError(
        'VALIDEZ_INVALIDA',
        'La fecha de validez no puede ser anterior a hoy',
      );
  }

  private async writeVersion(
    tx: Tx,
    quotationId: string,
    number: number,
    dto: QuotationBodyDto,
    ctx: ActionContext,
    changeReason: string | null,
  ) {
    const { lines, totals } = await buildLines(tx, dto.items, ctx.actor, dto.taxExempt ?? false);
    return tx.quotationVersion.create({
      data: {
        quotationId,
        number,
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        net: totals.net,
        taxRate: totals.taxRate,
        tax: totals.tax,
        total: totals.total,
        conditions: dto.conditions ?? null,
        notes: dto.notes ?? null,
        changeReason,
        createdById: ctx.actor.id,
        items: { create: lines },
      },
      include: { items: true },
    });
  }

  async create(dto: CreateQuotationDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const client = await tx.client.findUnique({ where: { id: dto.clientId } });
      if (!client || client.status !== 'ACTIVO')
        throw new BusinessError('CLIENTE_INVALIDO', 'El cliente no existe o está inactivo');
      await this.validateRefs(tx, dto.clientId, dto);
      const folio = await nextFolio(tx, 'COT');
      const qt = await tx.quotation.create({
        data: {
          folio,
          clientId: dto.clientId,
          projectId: dto.projectId ?? null,
          contactId: dto.contactId ?? null,
          validUntil: toDate(dto.validUntil)!,
          createdById: ctx.actor.id,
        },
      });
      const v = await this.writeVersion(tx, qt.id, 1, dto, ctx, null);
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'comercial',
          action: 'crear',
          entity: 'Quotation',
          entityId: qt.id,
          after: { ...qt, version1: v },
        },
        tx,
      );
      return tx.quotation.findUniqueOrThrow({ where: { id: qt.id }, include: DETAIL_INCLUDE });
    });
  }

  /** Bloquea la fila, verifica la versión optimista y el estado admitido. */
  private async lockFor(
    tx: Tx,
    id: string,
    version: number,
    allowed: QStatus[],
    ctx: ActionContext,
  ) {
    await tx.$executeRaw`SELECT 1 FROM quotations WHERE id = ${id}::uuid FOR UPDATE`;
    const qt = await tx.quotation.findFirst({ where: { id, ...this.scopeWhere(ctx) } });
    if (!qt) throw new NotFoundException('Cotización no encontrada');
    if (qt.version !== version) throw new ConcurrencyError();
    if (!allowed.includes(qt.status))
      throw new BusinessError(
        'ESTADO_INVALIDO',
        `Operación no permitida con la cotización en estado ${qt.status}`,
      );
    return qt;
  }

  /** Edición sólo en BORRADOR: reemplaza los ítems de la versión vigente (no enviada aún). */
  async update(id: string, dto: UpdateQuotationDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.lockFor(tx, id, dto.version, ['BORRADOR'], ctx);
      await this.validateRefs(tx, before.clientId, dto);
      const current = await tx.quotationVersion.findUniqueOrThrow({
        where: { quotationId_number: { quotationId: id, number: before.currentVersion } },
        include: { items: true },
      });
      await tx.quotationItem.deleteMany({ where: { versionId: current.id } });
      const { lines, totals } = await buildLines(tx, dto.items, ctx.actor, dto.taxExempt ?? false);
      await tx.quotationVersion.update({
        where: { id: current.id },
        data: {
          subtotal: totals.subtotal,
          discountTotal: totals.discountTotal,
          net: totals.net,
          taxRate: totals.taxRate,
          tax: totals.tax,
          total: totals.total,
          conditions: dto.conditions ?? null,
          notes: dto.notes ?? null,
          items: { create: lines },
        },
      });
      const after = await tx.quotation.update({
        where: { id },
        data: {
          projectId: dto.projectId ?? null,
          contactId: dto.contactId ?? null,
          validUntil: toDate(dto.validUntil)!,
          version: { increment: 1 },
        },
        include: DETAIL_INCLUDE,
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'comercial',
          action: 'editar',
          entity: 'Quotation',
          entityId: id,
          before: { ...before, items: current.items },
          after,
        },
        tx,
      );
      return after;
    });
  }

  /** Marca la cotización como enviada. El envío por correo y el PDF se incorporan en la Fase 5. */
  async send(id: string, dto: DecisionDto, ctx: ActionContext) {
    return this.transition(
      id,
      dto.version,
      ['BORRADOR'],
      'ENVIADA',
      ctx,
      'enviar',
      { sentAt: new Date() },
      dto.note,
    );
  }

  async approve(id: string, dto: DecisionDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const qt = await this.lockFor(tx, id, dto.version, ['ENVIADA'], ctx);
      if (qt.validUntil < todayChile())
        throw new BusinessError(
          'COTIZACION_VENCIDA',
          'La cotización está vencida: genere una nueva versión con nueva fecha de validez',
        );
      return this.applyTransition(tx, qt, 'APROBADA', ctx, 'aprobar', {
        decidedAt: new Date(),
        decidedById: ctx.actor.id,
        decisionNote: dto.note ?? null,
      });
    });
  }

  async reject(id: string, dto: ReasonVersionDto, ctx: ActionContext) {
    return this.transition(id, dto.version, ['ENVIADA'], 'RECHAZADA', ctx, 'rechazar', {
      decidedAt: new Date(),
      decidedById: ctx.actor.id,
      decisionNote: dto.reason,
    });
  }

  async cancel(id: string, dto: ReasonVersionDto, ctx: ActionContext) {
    return this.transition(
      id,
      dto.version,
      ['BORRADOR', 'ENVIADA', 'APROBADA', 'RECHAZADA'],
      'ANULADA',
      ctx,
      'anular',
      { decisionNote: dto.reason, decidedAt: new Date(), decidedById: ctx.actor.id },
    );
  }

  /** Nueva versión a partir de la vigente (las versiones anteriores quedan intactas). */
  async revise(id: string, dto: ReasonVersionDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const qt = await this.lockFor(tx, id, dto.version, ['ENVIADA', 'RECHAZADA'], ctx);
      const cur = await tx.quotationVersion.findUniqueOrThrow({
        where: { quotationId_number: { quotationId: id, number: qt.currentVersion } },
        include: { items: true },
      });
      const number = qt.currentVersion + 1;
      await tx.quotationVersion.create({
        data: {
          quotationId: id,
          number,
          subtotal: cur.subtotal,
          discountTotal: cur.discountTotal,
          net: cur.net,
          taxRate: cur.taxRate,
          tax: cur.tax,
          total: cur.total,
          conditions: cur.conditions,
          notes: cur.notes,
          changeReason: dto.reason,
          createdById: ctx.actor.id,
          items: { create: cur.items.map(({ id: _i, versionId: _v, ...it }) => it) },
        },
      });
      return this.applyTransition(
        tx,
        qt,
        'BORRADOR',
        ctx,
        'nueva_version',
        {
          currentVersion: number,
          sentAt: null,
          decidedAt: null,
          decidedById: null,
          decisionNote: null,
        },
        dto.reason,
      );
    });
  }

  /** Convierte una cotización aprobada en orden de trabajo (pendiente de aprobación). */
  async convert(id: string, dto: ConvertDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const qt = await this.lockFor(tx, id, dto.version, ['APROBADA'], ctx);
      if (dto.branchId) {
        const b = await tx.branch.findUnique({ where: { id: dto.branchId } });
        if (!b || !b.active)
          throw new BusinessError('SUCURSAL_INVALIDA', 'Sucursal inexistente o inactiva');
      }
      if (dto.responsibleId) {
        const u = await tx.user.findUnique({ where: { id: dto.responsibleId } });
        if (!u || u.status !== 'ACTIVO' || u.type !== 'INTERNO')
          throw new BusinessError('RESPONSABLE_INVALIDO', 'Responsable inexistente o inactivo');
      }
      if (dto.plannedStart && dto.plannedEnd && dto.plannedEnd < dto.plannedStart)
        throw new BusinessError(
          'FECHAS_INVALIDAS',
          'El término planificado no puede ser anterior al inicio',
        );
      const cur = await tx.quotationVersion.findUniqueOrThrow({
        where: { quotationId_number: { quotationId: id, number: qt.currentVersion } },
        include: { items: { orderBy: { position: 'asc' } } },
      });
      const folio = await nextFolio(tx, 'OT');
      const wo = await tx.workOrder.create({
        data: {
          folio,
          clientId: qt.clientId,
          projectId: qt.projectId,
          quotationId: qt.id,
          branchId: dto.branchId ?? null,
          responsibleId: dto.responsibleId ?? null,
          status: 'PENDIENTE_APROBACION',
          description: `Generada desde cotización ${qt.folio} v${qt.currentVersion}`,
          plannedStart: toDate(dto.plannedStart),
          plannedEnd: toDate(dto.plannedEnd),
          net: cur.net,
          createdById: ctx.actor.id,
          items: {
            create: cur.items.map((it) => ({
              position: it.position,
              serviceId: it.serviceId,
              description: it.description,
              unit: it.unit,
              quantity: it.quantity,
              unitPrice: it.unitPrice,
              lineTotal: it.lineTotal,
            })),
          },
          history: {
            create: {
              fromStatus: null,
              toStatus: 'PENDIENTE_APROBACION',
              reason: `Conversión de ${qt.folio}`,
              changedById: ctx.actor.id,
            },
          },
        },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'ordenes_trabajo',
          action: 'crear',
          entity: 'WorkOrder',
          entityId: wo.id,
          after: wo,
        },
        tx,
      );
      const updated = await this.applyTransition(tx, qt, 'CONVERTIDA', ctx, 'convertir', {});
      return { quotation: updated, workOrder: wo };
    });
  }

  private transition(
    id: string,
    version: number,
    from: QStatus[],
    to: QStatus,
    ctx: ActionContext,
    action: string,
    data: Prisma.QuotationUpdateInput,
    reason?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const qt = await this.lockFor(tx, id, version, from, ctx);
      return this.applyTransition(tx, qt, to, ctx, action, data, reason);
    });
  }

  private async applyTransition(
    tx: Tx,
    before: { id: string; status: QStatus },
    to: QStatus,
    ctx: ActionContext,
    action: string,
    data: Prisma.QuotationUpdateInput,
    reason?: string,
  ) {
    const after = await tx.quotation.update({
      where: { id: before.id },
      data: { ...data, status: to, version: { increment: 1 } },
      include: DETAIL_INCLUDE,
    });
    await this.audit.record(
      {
        ...auditBase(ctx),
        module: 'comercial',
        action,
        entity: 'Quotation',
        entityId: before.id,
        before,
        after: {
          status: after.status,
          version: after.version,
          currentVersion: after.currentVersion,
        },
        reason,
      },
      tx,
    );
    return after;
  }
}
