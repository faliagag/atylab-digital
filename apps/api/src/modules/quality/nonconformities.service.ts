import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { effectiveScope } from '@atylab/permissions';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service';
import { BusinessError, ConcurrencyError } from '../../common/http/errors';
import { orderBy, paginate } from '../../common/http/pagination';
import { auditBase, type ActionContext } from '../../common/http/action-context';
import type { AuthUser } from '../../common/http/request-context';
import { nextFolio } from '../../common/sequences';
import { AuditService } from '../audit/audit.service';
import { chileToday } from '../equipment/fitness';
import type {
  CaDto,
  CaImplementDto,
  CaQueryDto,
  CaVerifyDto,
  NcCloseDto,
  NcDto,
  NcQueryDto,
  NcTreatDto,
  ReasonDto,
} from './quality.dto';

export const toDate = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00.000Z`);
const NONE = { id: { in: [] as string[] } };
export const person = { select: { id: true, fullName: true } } as const;
const FINAL_NC = ['CERRADA', 'ANULADA'];

export function ncScope(actor: AuthUser): Prisma.NonconformityWhereInput | null {
  const s = effectiveScope(actor.grants, 'no_conformidades:ver');
  if (!s) return null;
  return s === 'propio' ? { createdById: actor.id } : {};
}
export function caScope(actor: AuthUser): Prisma.CorrectiveActionWhereInput | null {
  const s = effectiveScope(actor.grants, 'acciones_correctivas:ver');
  if (!s) return null;
  return s === 'propio' ? { responsibleId: actor.id } : {};
}

const ACTION = {
  responsible: person,
  verifiedBy: person,
  createdBy: person,
  nonconformity: { select: { id: true, code: true, title: true, status: true } },
} satisfies Prisma.CorrectiveActionInclude;

const DETAIL = {
  createdBy: person,
  closedBy: person,
  reports: {
    include: {
      report: { select: { id: true, code: true, revision: true, status: true, title: true } },
    },
  },
  actions: { orderBy: { createdAt: 'asc' }, include: ACTION },
  complaint: { select: { id: true, code: true } },
  finding: {
    select: { id: true, number: true, audit: { select: { id: true, code: true, title: true } } },
  },
} satisfies Prisma.NonconformityInclude;

@Injectable()
export class NonconformitiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Personas internas activas (para responsables, auditores, etc.). */
  people() {
    return this.prisma.user.findMany({
      where: { type: 'INTERNO', status: 'ACTIVO' },
      orderBy: { fullName: 'asc' },
      select: { id: true, fullName: true },
    });
  }

  async list(q: NcQueryDto, ctx: ActionContext) {
    const where: Prisma.NonconformityWhereInput = {
      AND: [
        ncScope(ctx.actor) ?? NONE,
        {
          status: q.status as Prisma.NonconformityWhereInput['status'],
          source: q.source as Prisma.NonconformityWhereInput['source'],
          ...(q.q
            ? {
                OR: [
                  { code: { contains: q.q, mode: 'insensitive' } },
                  { title: { contains: q.q, mode: 'insensitive' } },
                  { area: { contains: q.q, mode: 'insensitive' } },
                ],
              }
            : {}),
        },
      ],
    };
    const today = chileToday();
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.nonconformity.findMany({
        where,
        orderBy: orderBy(q.sort, ['code', 'detectedAt', 'status', 'createdAt'] as const, {
          createdAt: 'desc',
        }),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          createdBy: person,
          actions: { select: { status: true, dueDate: true } },
        },
      }),
      this.prisma.nonconformity.count({ where }),
    ]);
    return paginate(
      rows.map(({ actions, ...r }) => ({
        ...r,
        actionsTotal: actions.filter((a) => a.status !== 'ANULADA').length,
        actionsOpen: actions.filter((a) => ['PENDIENTE', 'IMPLEMENTADA'].includes(a.status)).length,
        actionsOverdue: actions.filter((a) => a.status === 'PENDIENTE' && a.dueDate < today).length,
      })),
      total,
      q,
    );
  }

  async get(id: string, ctx: ActionContext) {
    const r = await this.prisma.nonconformity.findFirst({
      where: { AND: [{ id }, ncScope(ctx.actor) ?? NONE] },
      include: DETAIL,
    });
    if (!r) throw new NotFoundException('No conformidad no encontrada');
    return r;
  }

  private async checkReports(tx: Tx, ids: string[] | undefined) {
    if (!ids?.length) return [];
    const unique = [...new Set(ids)];
    const found = await tx.testReport.findMany({
      where: { id: { in: unique }, status: { not: 'BORRADOR' } },
      select: { id: true },
    });
    if (found.length !== unique.length)
      throw new BusinessError(
        'INFORME_INVALIDO',
        'Uno o más informes no existen o no se emitieron',
      );
    return unique;
  }

  private async setReports(tx: Tx, id: string, ids: string[]) {
    await tx.nonconformityReport.deleteMany({ where: { nonconformityId: id } });
    if (ids.length)
      await tx.nonconformityReport.createMany({
        data: ids.map((reportId) => ({ nonconformityId: id, reportId })),
      });
  }

  /** Registra una NC dentro de una transacción (también desde quejas y auditorías). */
  async createIn(tx: Tx, dto: NcDto, ctx: ActionContext) {
    const detectedAt = toDate(dto.detectedAt);
    if (detectedAt > chileToday())
      throw new BusinessError('FECHA_FUTURA', 'La fecha de detección no puede ser futura');
    const reportIds = await this.checkReports(tx, dto.reportIds);
    const nc = await tx.nonconformity.create({
      data: {
        code: await nextFolio(tx, 'NC'),
        source: dto.source,
        title: dto.title,
        description: dto.description,
        area: dto.area ?? null,
        detectedAt,
        containment: dto.containment ?? null,
        workSuspended: dto.workSuspended ?? false,
        createdById: ctx.actor.id,
      },
    });
    await this.setReports(tx, nc.id, reportIds);
    await this.audit.record(
      {
        ...auditBase(ctx),
        module: 'no_conformidades',
        action: 'crear',
        entity: 'nonconformity',
        entityId: nc.id,
        after: { code: nc.code, source: nc.source, title: nc.title, reports: reportIds.length },
      },
      tx,
    );
    return nc;
  }

  create(dto: NcDto, ctx: ActionContext) {
    return this.prisma.$transaction((tx) => this.createIn(tx, dto, ctx));
  }

  private async lock(tx: Tx, id: string, version: number, ctx: ActionContext) {
    const r = await tx.nonconformity.findFirst({
      where: { AND: [{ id }, ncScope(ctx.actor) ?? NONE] },
    });
    if (!r) throw new NotFoundException('No conformidad no encontrada');
    if (r.version !== version) throw new ConcurrencyError();
    if (FINAL_NC.includes(r.status))
      throw new BusinessError('NC_CERRADA', 'La no conformidad está cerrada o anulada');
    return r;
  }

  /** Contención, evaluación del impacto, informes afectados, causa raíz y decisión de acción. */
  async treat(id: string, dto: NcTreatDto, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, id, dto.version, ctx);
      if (dto.reportIds) await this.setReports(tx, id, await this.checkReports(tx, dto.reportIds));
      const data = {
        containment: dto.containment,
        impact: dto.impact,
        workSuspended: dto.workSuspended,
        rootCause: dto.rootCause,
        requiresCorrectiveAction: dto.requiresCorrectiveAction,
      };
      await tx.nonconformity.update({
        where: { id },
        data: { ...data, status: 'EN_TRATAMIENTO', version: { increment: 1 } },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'no_conformidades',
          action: 'tratar',
          entity: 'nonconformity',
          entityId: id,
          before: {
            status: r.status,
            rootCause: r.rootCause,
            requiresCorrectiveAction: r.requiresCorrectiveAction,
          },
          after: { ...data, reports: dto.reportIds?.length },
        },
        tx,
      );
    });
    return this.get(id, ctx);
  }

  /**
   * Cierre por una persona distinta de quien la registró. Exige la evaluación del impacto y,
   * si requiere acción correctiva, causa raíz y al menos una acción verificada como eficaz,
   * sin acciones pendientes.
   */
  async close(id: string, dto: NcCloseDto, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, id, dto.version, ctx);
      if (r.createdById === ctx.actor.id)
        throw new ForbiddenException(
          'La no conformidad la cierra una persona distinta de quien la registró',
        );
      if (!r.impact)
        throw new BusinessError(
          'SIN_EVALUACION',
          'Registre la evaluación del impacto antes de cerrar',
        );
      if (r.requiresCorrectiveAction === null)
        throw new BusinessError(
          'SIN_DECISION',
          'Indique si la no conformidad requiere acción correctiva',
        );
      const actions = await tx.correctiveAction.findMany({ where: { nonconformityId: id } });
      if (actions.some((a) => ['PENDIENTE', 'IMPLEMENTADA'].includes(a.status)))
        throw new BusinessError(
          'ACCIONES_ABIERTAS',
          'Hay acciones correctivas sin implementar o sin verificar su eficacia',
        );
      if (r.requiresCorrectiveAction) {
        if (!r.rootCause)
          throw new BusinessError(
            'SIN_CAUSA',
            'Registre el análisis de causa raíz antes de cerrar',
          );
        if (!actions.some((a) => a.status === 'EFICAZ'))
          throw new BusinessError(
            'SIN_ACCION_EFICAZ',
            'Se requiere al menos una acción correctiva verificada como eficaz',
          );
      }
      await tx.nonconformity.update({
        where: { id },
        data: {
          status: 'CERRADA',
          closeNote: dto.closeNote,
          closedById: ctx.actor.id,
          closedAt: new Date(),
          version: { increment: 1 },
        },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'no_conformidades',
          action: 'cerrar',
          entity: 'nonconformity',
          entityId: id,
          after: { code: r.code, closeNote: dto.closeNote },
        },
        tx,
      );
    });
    return this.get(id, ctx);
  }

  async cancel(id: string, dto: ReasonDto, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, id, dto.version, ctx);
      if (await tx.correctiveAction.count({ where: { nonconformityId: id, status: 'EFICAZ' } }))
        throw new BusinessError(
          'NC_CON_ACCIONES',
          'Tiene acciones verificadas: ciérrela en lugar de anularla',
        );
      await tx.correctiveAction.updateMany({
        where: { nonconformityId: id, status: { in: ['PENDIENTE', 'IMPLEMENTADA'] } },
        data: { status: 'ANULADA', cancelReason: `NC anulada: ${dto.reason}`.slice(0, 1000) },
      });
      await tx.nonconformity.update({
        where: { id },
        data: { status: 'ANULADA', cancelReason: dto.reason, version: { increment: 1 } },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'no_conformidades',
          action: 'anular',
          entity: 'nonconformity',
          entityId: id,
          reason: dto.reason,
          before: { status: r.status },
        },
        tx,
      );
    });
    return this.get(id, ctx);
  }

  // ───────────── Acciones correctivas ─────────────

  async listActions(q: CaQueryDto, ctx: ActionContext) {
    const today = chileToday();
    const where: Prisma.CorrectiveActionWhereInput = {
      AND: [
        caScope(ctx.actor) ?? NONE,
        {
          status: q.status as Prisma.CorrectiveActionWhereInput['status'],
          ...(q.overdue === 'true' ? { status: 'PENDIENTE', dueDate: { lt: today } } : {}),
          ...(q.mine === 'true' ? { responsibleId: ctx.actor.id } : {}),
        },
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.correctiveAction.findMany({
        where,
        orderBy: orderBy(q.sort, ['code', 'dueDate', 'status', 'createdAt'] as const, {
          dueDate: 'asc',
        }),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: ACTION,
      }),
      this.prisma.correctiveAction.count({ where }),
    ]);
    return paginate(
      rows.map((a) => ({ ...a, overdue: a.status === 'PENDIENTE' && a.dueDate < today })),
      total,
      q,
    );
  }

  async addAction(ncId: string, dto: CaDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const nc = await tx.nonconformity.findFirst({
        where: { AND: [{ id: ncId }, ncScope(ctx.actor) ?? NONE] },
      });
      if (!nc) throw new NotFoundException('No conformidad no encontrada');
      if (FINAL_NC.includes(nc.status))
        throw new BusinessError('NC_CERRADA', 'La no conformidad está cerrada o anulada');
      const resp = await tx.user.findUnique({ where: { id: dto.responsibleId } });
      if (!resp || resp.type !== 'INTERNO' || resp.status !== 'ACTIVO')
        throw new BusinessError('RESPONSABLE_INVALIDO', 'El responsable debe ser personal activo');
      const dueDate = toDate(dto.dueDate);
      if (dueDate < nc.detectedAt)
        throw new BusinessError('FECHA_INVALIDA', 'El plazo no puede ser anterior a la detección');
      const a = await tx.correctiveAction.create({
        data: {
          code: await nextFolio(tx, 'AC'),
          nonconformityId: ncId,
          description: dto.description,
          responsibleId: dto.responsibleId,
          dueDate,
          createdById: ctx.actor.id,
        },
      });
      await tx.nonconformity.update({
        where: { id: ncId },
        data: {
          status: 'EN_TRATAMIENTO',
          requiresCorrectiveAction: nc.requiresCorrectiveAction ?? true,
          version: { increment: 1 },
        },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'acciones_correctivas',
          action: 'crear',
          entity: 'corrective_action',
          entityId: a.id,
          after: {
            code: a.code,
            nc: nc.code,
            responsibleId: a.responsibleId,
            dueDate: dto.dueDate,
          },
        },
        tx,
      );
      return a;
    });
  }

  private async lockAction(tx: Tx, id: string, version: number, ctx: ActionContext) {
    const a = await tx.correctiveAction.findFirst({
      where: { AND: [{ id }, caScope(ctx.actor) ?? NONE] },
    });
    if (!a) throw new NotFoundException('Acción correctiva no encontrada');
    if (a.version !== version) throw new ConcurrencyError();
    return a;
  }

  /** La implementa su responsable, describiendo lo hecho y la evidencia. */
  async implement(id: string, dto: CaImplementDto, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      const a = await this.lockAction(tx, id, dto.version, ctx);
      if (a.responsibleId !== ctx.actor.id)
        throw new ForbiddenException('La implementación la registra el responsable de la acción');
      if (a.status !== 'PENDIENTE')
        throw new BusinessError('ACCION_NO_PENDIENTE', 'La acción no está pendiente');
      await tx.correctiveAction.update({
        where: { id },
        data: {
          status: 'IMPLEMENTADA',
          implementationNote: dto.implementationNote,
          implementedAt: new Date(),
          version: { increment: 1 },
        },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'acciones_correctivas',
          action: 'implementar',
          entity: 'corrective_action',
          entityId: id,
          after: { implementationNote: dto.implementationNote },
        },
        tx,
      );
    });
    return { ok: true };
  }

  /** Verificación de eficacia por una persona distinta del responsable. */
  async verify(id: string, dto: CaVerifyDto, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      const a = await this.lockAction(tx, id, dto.version, ctx);
      if (a.responsibleId === ctx.actor.id)
        throw new ForbiddenException(
          'La eficacia la verifica una persona distinta del responsable',
        );
      if (a.status !== 'IMPLEMENTADA')
        throw new BusinessError('ACCION_NO_IMPLEMENTADA', 'La acción aún no se ha implementado');
      await tx.correctiveAction.update({
        where: { id },
        data: {
          status: dto.effective ? 'EFICAZ' : 'NO_EFICAZ',
          verificationNote: dto.verificationNote,
          verifiedById: ctx.actor.id,
          verifiedAt: new Date(),
          version: { increment: 1 },
        },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'acciones_correctivas',
          action: 'verificar',
          entity: 'corrective_action',
          entityId: id,
          after: { effective: dto.effective, verificationNote: dto.verificationNote },
        },
        tx,
      );
    });
    return { ok: true };
  }

  async cancelAction(id: string, dto: ReasonDto, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      const a = await this.lockAction(tx, id, dto.version, ctx);
      if (!['PENDIENTE', 'IMPLEMENTADA'].includes(a.status))
        throw new BusinessError('ACCION_FINAL', 'La acción ya fue verificada o anulada');
      await tx.correctiveAction.update({
        where: { id },
        data: { status: 'ANULADA', cancelReason: dto.reason, version: { increment: 1 } },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'acciones_correctivas',
          action: 'anular',
          entity: 'corrective_action',
          entityId: id,
          reason: dto.reason,
        },
        tx,
      );
    });
    return { ok: true };
  }
}
