import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { effectiveScope, hasPermission, type Action } from '@atylab/permissions';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service';
import { BusinessError, ConcurrencyError } from '../../common/http/errors';
import { orderBy, paginate } from '../../common/http/pagination';
import { auditBase, type ActionContext } from '../../common/http/action-context';
import type { AuthUser } from '../../common/http/request-context';
import { nextFolio } from '../../common/sequences';
import { AuditService } from '../audit/audit.service';
import { buildLines } from '../quotations/line-builder';
import { allowedTargets, pendingItems, transitionRule, type WoStatus } from './transitions';
import type {
  CreateWorkOrderDto,
  ItemStatusDto,
  TransitionDto,
  UpdateWorkOrderDto,
  WorkOrderQueryDto,
} from './work-orders.dto';

const toDate = (v?: string | null) =>
  v === undefined ? undefined : v === null ? null : new Date(`${v.slice(0, 10)}T00:00:00Z`);
const ITEM_EDITABLE: WoStatus[] = ['APROBADA', 'EN_EJECUCION', 'EN_REVISION'];

const DETAIL_INCLUDE = {
  client: { select: { id: true, legalName: true, rut: true } },
  project: { select: { id: true, code: true, name: true } },
  quotation: { select: { id: true, folio: true, currentVersion: true } },
  branch: { select: { id: true, code: true, name: true } },
  responsible: { select: { id: true, fullName: true } },
  items: { orderBy: { position: 'asc' } },
  history: { orderBy: { changedAt: 'asc' } },
  invoices: { select: { id: true, folio: true, status: true, total: true } },
} satisfies Prisma.WorkOrderInclude;

/** Filtro de visibilidad según el alcance del permiso: global, sucursal(es) del usuario o propias. */
export function workOrderScope(
  actor: AuthUser,
  action: Action = 'ver',
): Prisma.WorkOrderWhereInput | null {
  const scope = effectiveScope(actor.grants, `ordenes_trabajo:${action}` as never);
  if (!scope) return null;
  if (scope === 'global') return {};
  if (scope === 'sucursal')
    return {
      OR: [
        { branchId: { in: actor.branchIds } },
        { responsibleId: actor.id },
        { createdById: actor.id },
      ],
    };
  return { OR: [{ responsibleId: actor.id }, { createdById: actor.id }] };
}

/** Agrega las transiciones que el usuario puede ejecutar (para mostrar sólo acciones válidas). */
function withTransitions<T extends { status: WoStatus }>(wo: T, actor: AuthUser) {
  const allowedTransitions = allowedTargets(wo.status).filter((to) =>
    hasPermission(
      actor.grants,
      `ordenes_trabajo:${transitionRule(wo.status, to)!.action}` as never,
    ),
  );
  return { ...wo, allowedTransitions };
}

@Injectable()
export class WorkOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(q: WorkOrderQueryDto, ctx: ActionContext) {
    const where: Prisma.WorkOrderWhereInput = {
      AND: [
        workOrderScope(ctx.actor) ?? { id: { in: [] } },
        {
          clientId: q.clientId,
          projectId: q.projectId,
          branchId: q.branchId,
          status: q.status,
          ...(q.q
            ? {
                OR: [
                  { folio: { contains: q.q, mode: 'insensitive' } },
                  { client: { legalName: { contains: q.q, mode: 'insensitive' } } },
                  { description: { contains: q.q, mode: 'insensitive' } },
                ],
              }
            : {}),
        },
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.workOrder.findMany({
        where,
        orderBy: orderBy(q.sort, ['folio', 'createdAt', 'plannedStart', 'status'] as const, {
          createdAt: 'desc',
        }),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          client: { select: { id: true, legalName: true } },
          project: { select: { id: true, code: true, name: true } },
          branch: { select: { id: true, name: true } },
          responsible: { select: { id: true, fullName: true } },
          _count: { select: { items: true } },
        },
      }),
      this.prisma.workOrder.count({ where }),
    ]);
    return paginate(rows, total, q);
  }

  async get(id: string, ctx: ActionContext) {
    const wo = await this.prisma.workOrder.findFirst({
      where: { AND: [{ id }, workOrderScope(ctx.actor) ?? { id: { in: [] } }] },
      include: DETAIL_INCLUDE,
    });
    if (!wo) throw new NotFoundException('Orden de trabajo no encontrada');
    return withTransitions(wo, ctx.actor);
  }

  private async validateRefs(
    tx: Tx,
    clientId: string,
    dto: {
      projectId?: string | null;
      branchId?: string | null;
      responsibleId?: string | null;
      plannedStart?: string | null;
      plannedEnd?: string | null;
    },
    actor: AuthUser,
  ) {
    if (dto.projectId) {
      const p = await tx.project.findUnique({ where: { id: dto.projectId } });
      if (!p || p.clientId !== clientId)
        throw new BusinessError('OBRA_INVALIDA', 'La obra no pertenece al cliente');
    }
    if (dto.branchId) {
      const b = await tx.branch.findUnique({ where: { id: dto.branchId } });
      if (!b || !b.active)
        throw new BusinessError('SUCURSAL_INVALIDA', 'Sucursal inexistente o inactiva');
      if (
        effectiveScope(actor.grants, 'ordenes_trabajo:crear') === 'sucursal' &&
        !actor.branchIds.includes(dto.branchId)
      )
        throw new ForbiddenException('Sólo puede asignar órdenes a sus sucursales');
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
  }

  /** OT manual (sin cotización), por ejemplo para servicios en convenio. Nace en BORRADOR. */
  async create(dto: CreateWorkOrderDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const client = await tx.client.findUnique({ where: { id: dto.clientId } });
      if (!client || client.status !== 'ACTIVO')
        throw new BusinessError('CLIENTE_INVALIDO', 'El cliente no existe o está inactivo');
      await this.validateRefs(tx, dto.clientId, dto, ctx.actor);
      const { lines, totals } = await buildLines(tx, dto.items, ctx.actor);
      const folio = await nextFolio(tx, 'OT');
      const wo = await tx.workOrder.create({
        data: {
          folio,
          clientId: dto.clientId,
          projectId: dto.projectId ?? null,
          branchId: dto.branchId ?? null,
          responsibleId: dto.responsibleId ?? null,
          description: dto.description ?? null,
          plannedStart: toDate(dto.plannedStart) ?? null,
          plannedEnd: toDate(dto.plannedEnd) ?? null,
          net: totals.net,
          createdById: ctx.actor.id,
          items: { create: lines.map(({ discountPct: _d, ...l }) => l) },
          history: {
            create: { fromStatus: null, toStatus: 'BORRADOR', changedById: ctx.actor.id },
          },
        },
        include: DETAIL_INCLUDE,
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
      return withTransitions(wo, ctx.actor);
    });
  }

  private async lock(tx: Tx, id: string, version: number, actor: AuthUser, action: Action) {
    await tx.$executeRaw`SELECT 1 FROM work_orders WHERE id = ${id}::uuid FOR UPDATE`;
    const scope = workOrderScope(actor, action);
    if (!scope) throw new ForbiddenException('No tiene permiso para esta operación');
    const wo = await tx.workOrder.findFirst({
      where: { AND: [{ id }, scope] },
      include: { items: true },
    });
    if (!wo) throw new NotFoundException('Orden de trabajo no encontrada');
    if (wo.version !== version) throw new ConcurrencyError();
    return wo;
  }

  /** Edición sólo en BORRADOR (las OT aprobadas no cambian su alcance comercial). */
  async update(id: string, dto: UpdateWorkOrderDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.lock(tx, id, dto.version, ctx.actor, 'editar');
      if (before.status !== 'BORRADOR')
        throw new BusinessError('ESTADO_INVALIDO', 'Sólo se pueden editar órdenes en borrador');
      await this.validateRefs(tx, before.clientId, dto, ctx.actor);
      const { lines, totals } = await buildLines(tx, dto.items, ctx.actor);
      await tx.workOrderItem.deleteMany({ where: { workOrderId: id } });
      const after = await tx.workOrder.update({
        where: { id },
        data: {
          projectId: dto.projectId ?? null,
          branchId: dto.branchId ?? null,
          responsibleId: dto.responsibleId ?? null,
          description: dto.description ?? null,
          plannedStart: toDate(dto.plannedStart) ?? null,
          plannedEnd: toDate(dto.plannedEnd) ?? null,
          net: totals.net,
          version: { increment: 1 },
          items: { create: lines.map(({ discountPct: _d, ...l }) => l) },
        },
        include: DETAIL_INCLUDE,
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'ordenes_trabajo',
          action: 'editar',
          entity: 'WorkOrder',
          entityId: id,
          before,
          after,
        },
        tx,
      );
      return withTransitions(after, ctx.actor);
    });
  }

  async transition(id: string, dto: TransitionDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.workOrder.findUnique({ where: { id }, select: { status: true } });
      if (!current) throw new NotFoundException('Orden de trabajo no encontrada');
      const rule = transitionRule(current.status, dto.to);
      if (!rule)
        throw new BusinessError(
          'TRANSICION_INVALIDA',
          `No se puede pasar de ${current.status} a ${dto.to}`,
        );
      if (!hasPermission(ctx.actor.grants, `ordenes_trabajo:${rule.action}` as never))
        throw new ForbiddenException('No tiene permiso para este cambio de estado');
      const wo = await this.lock(tx, id, dto.version, ctx.actor, rule.action);
      if (wo.status !== current.status) throw new ConcurrencyError();
      if (rule.reasonRequired && !dto.reason)
        throw new BusinessError('MOTIVO_REQUERIDO', 'Este cambio de estado requiere un motivo');

      const data: Prisma.WorkOrderUpdateInput = { status: dto.to, version: { increment: 1 } };
      if (dto.to === 'EN_EJECUCION' && !wo.startedAt) data.startedAt = new Date();
      if (dto.to === 'FINALIZADA') data.finishedAt = new Date();
      if (dto.to === 'CERRADA') {
        const pending = pendingItems(wo.items);
        if (pending.length > 0) {
          if (!dto.closeException)
            throw new BusinessError(
              'ITEMS_PENDIENTES',
              `Hay ${pending.length} ítem(s) sin completar. El cierre requiere una excepción autorizada.`,
              422,
              { pending: pending.map((p) => p.position) },
            );
          if (!hasPermission(ctx.actor.grants, 'ordenes_trabajo:aprobar', 'global'))
            throw new ForbiddenException(
              'La excepción de cierre requiere aprobación con alcance global',
            );
          if (!dto.reason)
            throw new BusinessError(
              'MOTIVO_REQUERIDO',
              'La excepción de cierre requiere un motivo',
            );
          data.closeExceptionReason = dto.reason;
          data.closeExceptionById = ctx.actor.id;
        }
        data.closedAt = new Date();
      }
      const after = await tx.workOrder.update({ where: { id }, data, include: DETAIL_INCLUDE });
      await tx.workOrderStatusHistory.create({
        data: {
          workOrderId: id,
          fromStatus: wo.status,
          toStatus: dto.to,
          reason: dto.reason ?? null,
          changedById: ctx.actor.id,
        },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'ordenes_trabajo',
          action: dto.to === 'ANULADA' ? 'anular' : 'cambiar_estado',
          entity: 'WorkOrder',
          entityId: id,
          before: { status: wo.status },
          after: { status: dto.to, closeException: !!data.closeExceptionReason },
          reason: dto.reason ?? null,
        },
        tx,
      );
      return withTransitions(after, ctx.actor);
    });
  }

  async setItemStatus(id: string, itemId: string, dto: ItemStatusDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const wo = await this.lock(tx, id, dto.version, ctx.actor, 'editar');
      if (!ITEM_EDITABLE.includes(wo.status))
        throw new BusinessError(
          'ESTADO_INVALIDO',
          'El avance de ítems sólo se registra en órdenes aprobadas o en ejecución',
        );
      const item = wo.items.find((i) => i.id === itemId);
      if (!item) throw new NotFoundException('Ítem no encontrado');
      if (dto.status === 'ANULADO' && !hasPermission(ctx.actor.grants, 'ordenes_trabajo:anular'))
        throw new ForbiddenException('Anular un ítem requiere permiso de anulación');
      await tx.workOrderItem.update({ where: { id: itemId }, data: { status: dto.status } });
      await tx.workOrder.update({ where: { id }, data: { version: { increment: 1 } } });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'ordenes_trabajo',
          action: 'editar',
          entity: 'WorkOrderItem',
          entityId: itemId,
          before: { status: item.status },
          after: { status: dto.status },
        },
        tx,
      );
      return withTransitions(
        await tx.workOrder.findUniqueOrThrow({ where: { id }, include: DETAIL_INCLUDE }),
        ctx.actor,
      );
    });
  }
}
