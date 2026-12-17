import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { effectiveScope, type PermissionCode } from '@atylab/permissions';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service';
import { BusinessError, ConcurrencyError } from '../../common/http/errors';
import { orderBy, paginate } from '../../common/http/pagination';
import { auditBase, type ActionContext } from '../../common/http/action-context';
import type { AuthUser } from '../../common/http/request-context';
import { AuditService } from '../audit/audit.service';
import { addDays, chileToday, evaluateFitness, type Fitness } from './fitness';
import type {
  CalibrationCancelDto,
  CalibrationDto,
  CalibrationReviewDto,
  EquipmentDto,
  EquipmentQueryDto,
  EquipmentStatusDto,
  MaintenanceDto,
  UpdateEquipmentDto,
  VerificationDto,
} from './equipment.dto';

const NONE = { id: { in: [] as string[] } };

/** Visibilidad: global, equipos de las sucursales del usuario (o sin sucursal), o a su cargo. */
export function equipmentScope(
  actor: AuthUser,
  code: PermissionCode = 'equipos:ver',
): Prisma.EquipmentWhereInput | null {
  const s = effectiveScope(actor.grants, code);
  if (!s) return null;
  if (s === 'global') return {};
  if (s === 'sucursal')
    return {
      OR: [{ branchId: { in: actor.branchIds } }, { branchId: null }, { responsibleId: actor.id }],
    };
  return { responsibleId: actor.id };
}

/** Relaciones necesarias para calcular la aptitud. */
export const FITNESS_INCLUDE = {
  calibrations: {
    where: { status: 'APROBADA' },
    orderBy: [{ calibratedAt: 'desc' }, { approvedAt: 'desc' }],
    take: 1,
    select: { id: true, result: true, dueAt: true, calibratedAt: true },
  },
  verifications: {
    orderBy: [{ performedAt: 'desc' }, { createdAt: 'desc' }],
    take: 1,
    select: { result: true, nextDueAt: true, performedAt: true },
  },
} satisfies Prisma.EquipmentInclude;

type WithFitnessData = Prisma.EquipmentGetPayload<{ include: typeof FITNESS_INCLUDE }>;

export function fitnessOf(e: WithFitnessData, today = chileToday()): Fitness {
  return evaluateFitness(
    {
      status: e.status,
      requiresCalibration: e.requiresCalibration,
      requiresVerification: e.requiresVerification,
      lastCalibration: e.calibrations[0] ?? null,
      lastVerification: e.verifications[0] ?? null,
    },
    today,
  );
}

const toDate = (s: string) => new Date(`${s}T00:00:00.000Z`);

@Injectable()
export class EquipmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(q: EquipmentQueryDto, ctx: ActionContext) {
    const where: Prisma.EquipmentWhereInput = {
      AND: [
        equipmentScope(ctx.actor) ?? NONE,
        {
          status: q.status,
          branchId: q.branchId,
          ...(q.category ? { category: { equals: q.category, mode: 'insensitive' } } : {}),
          ...(q.q
            ? {
                OR: [
                  { code: { contains: q.q, mode: 'insensitive' } },
                  { name: { contains: q.q, mode: 'insensitive' } },
                  { serialNumber: { contains: q.q, mode: 'insensitive' } },
                  { brand: { contains: q.q, mode: 'insensitive' } },
                ],
              }
            : {}),
        },
      ],
    };
    const include = {
      ...FITNESS_INCLUDE,
      branch: { select: { id: true, name: true } },
      responsible: { select: { id: true, fullName: true } },
    } satisfies Prisma.EquipmentInclude;
    const sort = orderBy(q.sort, ['code', 'name', 'category', 'status'] as const, { code: 'asc' });
    const today = chileToday();
    if (q.apto) {
      // La aptitud se calcula: se filtra en memoria (el inventario de un laboratorio es acotado).
      const all = await this.prisma.equipment.findMany({ where, orderBy: sort, include });
      const wanted = q.apto === 'true';
      const rows = all
        .map((e) => ({ ...e, fitness: fitnessOf(e, today) }))
        .filter((e) => e.fitness.apto === wanted);
      const start = (q.page - 1) * q.pageSize;
      return paginate(rows.slice(start, start + q.pageSize), rows.length, q);
    }
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.equipment.findMany({
        where,
        orderBy: sort,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include,
      }),
      this.prisma.equipment.count({ where }),
    ]);
    return paginate(
      rows.map((e) => ({ ...e, fitness: fitnessOf(e, today) })),
      total,
      q,
    );
  }

  async categories() {
    const rows = await this.prisma.equipment.findMany({
      distinct: ['category'],
      select: { category: true },
      orderBy: { category: 'asc' },
    });
    return rows.map((r) => r.category);
  }

  async get(id: string, ctx: ActionContext) {
    const e = await this.prisma.equipment.findFirst({
      where: { AND: [{ id }, equipmentScope(ctx.actor) ?? NONE] },
      include: {
        ...FITNESS_INCLUDE,
        branch: { select: { id: true, name: true } },
        responsible: { select: { id: true, fullName: true } },
      },
    });
    if (!e) throw new NotFoundException('Equipo no encontrado');
    const [calibrations, verifications, maintenances, usage] = await Promise.all([
      this.prisma.equipmentCalibration.findMany({
        where: { equipmentId: id },
        orderBy: [{ calibratedAt: 'desc' }, { recordedAt: 'desc' }],
        include: {
          recordedBy: { select: { id: true, fullName: true } },
          approvedBy: { select: { id: true, fullName: true } },
        },
      }),
      this.prisma.equipmentVerification.findMany({
        where: { equipmentId: id },
        orderBy: [{ performedAt: 'desc' }, { createdAt: 'desc' }],
        include: { performedBy: { select: { id: true, fullName: true } } },
      }),
      this.prisma.equipmentMaintenance.findMany({
        where: { equipmentId: id },
        orderBy: [{ performedAt: 'desc' }, { createdAt: 'desc' }],
        include: { recordedBy: { select: { id: true, fullName: true } } },
      }),
      this.prisma.testRunEquipment.findMany({
        where: { equipmentId: id },
        orderBy: { testRun: { recordedAt: 'desc' } },
        take: 20,
        select: {
          calibrationDueAt: true,
          testRun: {
            select: {
              id: true,
              code: true,
              status: true,
              recordedAt: true,
              sample: { select: { code: true } },
            },
          },
        },
      }),
    ]);
    const { calibrations: _c, verifications: _v, ...rest } = e;
    return {
      ...rest,
      fitness: fitnessOf(e),
      calibrations,
      verifications,
      maintenances,
      usage,
      nextMaintenanceAt: maintenances.find((m) => m.nextDueAt)?.nextDueAt ?? null,
    };
  }

  private async checkRefs(tx: Tx, dto: Partial<EquipmentDto>) {
    if (dto.responsibleId) {
      const u = await tx.user.findUnique({ where: { id: dto.responsibleId } });
      if (!u || u.type !== 'INTERNO' || u.status !== 'ACTIVO')
        throw new BusinessError(
          'RESPONSABLE_INVALIDO',
          'El responsable debe ser un usuario interno activo',
        );
    }
    if (dto.branchId) {
      const b = await tx.branch.findUnique({ where: { id: dto.branchId } });
      if (!b || !b.active)
        throw new BusinessError('SUCURSAL_INVALIDA', 'Sucursal inexistente o inactiva');
    }
  }

  private checkIntervals(d: {
    requiresCalibration?: boolean;
    calibrationIntervalDays?: number | null;
    requiresVerification?: boolean;
    verificationIntervalDays?: number | null;
  }) {
    if (d.requiresVerification && !d.verificationIntervalDays)
      throw new BusinessError(
        'INTERVALO_REQUERIDO',
        'Indique el intervalo de verificación intermedia (días)',
      );
  }

  async create(dto: EquipmentDto, ctx: ActionContext) {
    this.checkIntervals(dto);
    return this.prisma.$transaction(async (tx) => {
      await this.checkRefs(tx, dto);
      if (await tx.equipment.findUnique({ where: { code: dto.code } }))
        throw new BusinessError('CODIGO_DUPLICADO', `Ya existe un equipo con código ${dto.code}`);
      const e = await tx.equipment.create({ data: dto });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'equipos',
          action: 'crear',
          entity: 'Equipment',
          entityId: e.id,
          after: e,
        },
        tx,
      );
      return e;
    });
  }

  async update(id: string, dto: UpdateEquipmentDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.equipment.findFirst({
        where: { AND: [{ id }, equipmentScope(ctx.actor, 'equipos:editar') ?? NONE] },
      });
      if (!before) throw new NotFoundException('Equipo no encontrado');
      if (before.status === 'DADO_DE_BAJA')
        throw new BusinessError('ESTADO_INVALIDO', 'Un equipo dado de baja no se modifica');
      const { version, ...data } = dto;
      this.checkIntervals({ ...before, ...data });
      await this.checkRefs(tx, data);
      if (
        data.code &&
        data.code !== before.code &&
        (await tx.equipment.findUnique({ where: { code: data.code } }))
      )
        throw new BusinessError('CODIGO_DUPLICADO', `Ya existe un equipo con código ${data.code}`);
      const r = await tx.equipment.updateMany({
        where: { id, version },
        data: { ...data, version: { increment: 1 } },
      });
      if (r.count !== 1) throw new ConcurrencyError();
      const after = await tx.equipment.findUniqueOrThrow({ where: { id } });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'equipos',
          action: 'editar',
          entity: 'Equipment',
          entityId: id,
          before,
          after,
        },
        tx,
      );
      return after;
    });
  }

  /** Puesta fuera de servicio, retorno a operación o baja definitiva, siempre con motivo. */
  async changeStatus(id: string, dto: EquipmentStatusDto, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      const e = await this.lockEquipment(tx, id, ctx, 'equipos:editar');
      if (e.version !== dto.version) throw new ConcurrencyError();
      if (e.status === 'DADO_DE_BAJA')
        throw new BusinessError('ESTADO_INVALIDO', 'Un equipo dado de baja no cambia de estado');
      if (e.status === dto.status)
        throw new BusinessError('ESTADO_INVALIDO', 'El equipo ya está en ese estado');
      await tx.equipment.update({
        where: { id },
        data: { status: dto.status, statusReason: dto.reason, version: { increment: 1 } },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'equipos',
          action: dto.status === 'DADO_DE_BAJA' ? 'dar_de_baja' : 'cambiar_estado',
          entity: 'Equipment',
          entityId: id,
          before: { status: e.status },
          after: { status: dto.status },
          reason: dto.reason,
        },
        tx,
      );
    });
    return this.get(id, ctx);
  }

  private async lockEquipment(tx: Tx, id: string, ctx: ActionContext, code: PermissionCode) {
    await tx.$executeRaw`SELECT 1 FROM equipment WHERE id = ${id}::uuid FOR UPDATE`;
    const e = await tx.equipment.findFirst({
      where: { AND: [{ id }, equipmentScope(ctx.actor, code) ?? NONE] },
    });
    if (!e) throw new NotFoundException('Equipo no encontrado');
    return e;
  }

  // ---------------------------------------------------------------------------
  // Calibraciones
  // ---------------------------------------------------------------------------

  async addCalibration(id: string, dto: CalibrationDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const e = await this.lockEquipment(tx, id, ctx, 'calibraciones:crear');
      if (e.status === 'DADO_DE_BAJA')
        throw new BusinessError('ESTADO_INVALIDO', 'El equipo está dado de baja');
      const calibratedAt = toDate(dto.calibratedAt);
      if (calibratedAt > chileToday())
        throw new BusinessError('FECHA_INVALIDA', 'La fecha de calibración no puede ser futura');
      let dueAt: Date;
      if (dto.dueAt) dueAt = toDate(dto.dueAt);
      else if (e.calibrationIntervalDays) dueAt = addDays(calibratedAt, e.calibrationIntervalDays);
      else
        throw new BusinessError(
          'VENCIMIENTO_REQUERIDO',
          'Indique la fecha de vencimiento o configure el intervalo de calibración del equipo',
        );
      if (dueAt <= calibratedAt)
        throw new BusinessError(
          'FECHA_INVALIDA',
          'El vencimiento debe ser posterior a la calibración',
        );
      const c = await tx.equipmentCalibration.create({
        data: {
          equipmentId: id,
          certificateNumber: dto.certificateNumber,
          provider: dto.provider,
          calibratedAt,
          dueAt,
          result: dto.result,
          evaluation: dto.evaluation ?? null,
          recordedById: ctx.actor.id,
        },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'calibraciones',
          action: 'crear',
          entity: 'EquipmentCalibration',
          entityId: c.id,
          after: c,
        },
        tx,
      );
      return c;
    });
  }

  private async lockCalibration(
    tx: Tx,
    calId: string,
    version: number,
    ctx: ActionContext,
    code: PermissionCode,
  ) {
    await tx.$executeRaw`SELECT 1 FROM equipment_calibrations WHERE id = ${calId}::uuid FOR UPDATE`;
    const c = await tx.equipmentCalibration.findFirst({
      where: { id: calId, equipment: equipmentScope(ctx.actor, code) ?? NONE },
    });
    if (!c) throw new NotFoundException('Calibración no encontrada');
    if (c.version !== version) throw new ConcurrencyError();
    if (c.status !== 'REGISTRADA')
      throw new BusinessError('ESTADO_INVALIDO', `La calibración está ${c.status.toLowerCase()}`);
    return c;
  }

  /** Aprobación independiente: quien aprueba revisa el certificado y no puede ser quien lo registró. */
  async approveCalibration(calId: string, dto: CalibrationReviewDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const c = await this.lockCalibration(tx, calId, dto.version, ctx, 'calibraciones:aprobar');
      if (c.recordedById === ctx.actor.id)
        throw new ForbiddenException(
          'La calibración debe aprobarla una persona distinta de quien la registró',
        );
      const updated = await tx.equipmentCalibration.update({
        where: { id: calId },
        data: {
          status: 'APROBADA',
          approvedById: ctx.actor.id,
          approvedAt: new Date(),
          version: { increment: 1 },
        },
      });
      // Una calibración no conforme deja el equipo fuera de servicio hasta su ajuste y nueva calibración.
      if (c.result === 'NO_CONFORME')
        await this.outOfService(
          tx,
          c.equipmentId,
          `Calibración no conforme (certificado ${c.certificateNumber})`,
          ctx,
        );
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'calibraciones',
          action: 'aprobar',
          entity: 'EquipmentCalibration',
          entityId: calId,
          before: { status: 'REGISTRADA' },
          after: { status: 'APROBADA', result: c.result },
        },
        tx,
      );
      return updated;
    });
  }

  async cancelCalibration(calId: string, dto: CalibrationCancelDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockCalibration(tx, calId, dto.version, ctx, 'calibraciones:anular');
      const updated = await tx.equipmentCalibration.update({
        where: { id: calId },
        data: { status: 'ANULADA', cancelReason: dto.reason, version: { increment: 1 } },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'calibraciones',
          action: 'anular',
          entity: 'EquipmentCalibration',
          entityId: calId,
          before: { status: 'REGISTRADA' },
          after: { status: 'ANULADA' },
          reason: dto.reason,
        },
        tx,
      );
      return updated;
    });
  }

  private async outOfService(tx: Tx, equipmentId: string, reason: string, ctx: ActionContext) {
    const e = await tx.equipment.findUniqueOrThrow({ where: { id: equipmentId } });
    if (e.status !== 'OPERATIVO') return;
    await tx.equipment.update({
      where: { id: equipmentId },
      data: { status: 'FUERA_DE_SERVICIO', statusReason: reason, version: { increment: 1 } },
    });
    await this.audit.record(
      {
        ...auditBase(ctx),
        module: 'equipos',
        action: 'cambiar_estado',
        entity: 'Equipment',
        entityId: equipmentId,
        before: { status: 'OPERATIVO' },
        after: { status: 'FUERA_DE_SERVICIO' },
        reason,
      },
      tx,
    );
  }

  // ---------------------------------------------------------------------------
  // Verificaciones intermedias y mantenimiento (registros inmutables)
  // ---------------------------------------------------------------------------

  async addVerification(id: string, dto: VerificationDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const e = await this.lockEquipment(tx, id, ctx, 'calibraciones:crear');
      if (e.status === 'DADO_DE_BAJA')
        throw new BusinessError('ESTADO_INVALIDO', 'El equipo está dado de baja');
      const performedAt = toDate(dto.performedAt);
      if (performedAt > chileToday())
        throw new BusinessError('FECHA_INVALIDA', 'La fecha de verificación no puede ser futura');
      const nextDueAt = dto.nextDueAt
        ? toDate(dto.nextDueAt)
        : e.verificationIntervalDays
          ? addDays(performedAt, e.verificationIntervalDays)
          : null;
      if (nextDueAt && nextDueAt <= performedAt)
        throw new BusinessError('FECHA_INVALIDA', 'La próxima verificación debe ser posterior');
      const v = await tx.equipmentVerification.create({
        data: {
          equipmentId: id,
          performedAt,
          nextDueAt,
          result: dto.result,
          details: dto.details,
          performedById: ctx.actor.id,
        },
      });
      if (dto.result === 'NO_CONFORME')
        await this.outOfService(tx, id, 'Verificación intermedia no conforme', ctx);
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'calibraciones',
          action: 'verificar',
          entity: 'EquipmentVerification',
          entityId: v.id,
          after: v,
        },
        tx,
      );
      return v;
    });
  }

  async addMaintenance(id: string, dto: MaintenanceDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const e = await this.lockEquipment(tx, id, ctx, 'equipos:editar');
      if (e.status === 'DADO_DE_BAJA')
        throw new BusinessError('ESTADO_INVALIDO', 'El equipo está dado de baja');
      const performedAt = toDate(dto.performedAt);
      if (performedAt > chileToday())
        throw new BusinessError('FECHA_INVALIDA', 'La fecha de mantenimiento no puede ser futura');
      const nextDueAt = dto.nextDueAt
        ? toDate(dto.nextDueAt)
        : e.maintenanceIntervalDays
          ? addDays(performedAt, e.maintenanceIntervalDays)
          : null;
      if (nextDueAt && nextDueAt <= performedAt)
        throw new BusinessError('FECHA_INVALIDA', 'El próximo mantenimiento debe ser posterior');
      const m = await tx.equipmentMaintenance.create({
        data: {
          equipmentId: id,
          type: dto.type,
          performedAt,
          performedBy: dto.performedBy,
          description: dto.description,
          nextDueAt,
          recordedById: ctx.actor.id,
        },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'equipos',
          action: 'mantenimiento',
          entity: 'EquipmentMaintenance',
          entityId: m.id,
          after: m,
        },
        tx,
      );
      return m;
    });
  }

  /** Vencimientos próximos y vencidos (calibración, verificación, mantenimiento) de equipos en uso. */
  async pendingCalibrations(ctx: ActionContext) {
    return this.prisma.equipmentCalibration.findMany({
      where: {
        status: 'REGISTRADA',
        equipment: equipmentScope(ctx.actor, 'calibraciones:ver') ?? NONE,
      },
      orderBy: { recordedAt: 'asc' },
      include: {
        equipment: { select: { id: true, code: true, name: true } },
        recordedBy: { select: { id: true, fullName: true } },
      },
    });
  }

  async due(days: number, ctx: ActionContext) {
    const today = chileToday();
    const limit = addDays(today, days);
    const list = await this.prisma.equipment.findMany({
      where: { AND: [equipmentScope(ctx.actor) ?? NONE, { status: { not: 'DADO_DE_BAJA' } }] },
      include: {
        ...FITNESS_INCLUDE,
        maintenances: { orderBy: { performedAt: 'desc' }, take: 1, select: { nextDueAt: true } },
        branch: { select: { name: true } },
        responsible: { select: { fullName: true } },
      },
      orderBy: { code: 'asc' },
    });
    const items: {
      equipmentId: string;
      code: string;
      name: string;
      branch: string | null;
      responsible: string | null;
      kind: 'CALIBRACION' | 'VERIFICACION' | 'MANTENIMIENTO';
      dueAt: Date | null;
      overdue: boolean;
    }[] = [];
    for (const e of list) {
      const push = (kind: (typeof items)[number]['kind'], dueAt: Date | null) => {
        if (dueAt && dueAt > limit) return;
        items.push({
          equipmentId: e.id,
          code: e.code,
          name: e.name,
          branch: e.branch?.name ?? null,
          responsible: e.responsible?.fullName ?? null,
          kind,
          dueAt,
          overdue: !dueAt || dueAt < today,
        });
      };
      if (e.requiresCalibration) push('CALIBRACION', e.calibrations[0]?.dueAt ?? null);
      if (e.requiresVerification) push('VERIFICACION', e.verifications[0]?.nextDueAt ?? null);
      const m = e.maintenances[0]?.nextDueAt;
      if (m) push('MANTENIMIENTO', m);
    }
    items.sort((a, b) => (a.dueAt?.getTime() ?? 0) - (b.dueAt?.getTime() ?? 0));
    return items;
  }
}
