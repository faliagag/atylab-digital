import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { hasPermission, type PermissionCode } from '@atylab/permissions';
import { calculate, type CalculationDef } from '@atylab/calculations';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service';
import { BusinessError, ConcurrencyError } from '../../common/http/errors';
import { orderBy, paginate } from '../../common/http/pagination';
import { auditBase, type ActionContext } from '../../common/http/action-context';
import { nextFolio } from '../../common/sequences';
import { AuditService } from '../audit/audit.service';
import { NONE, runScope } from './scope';
import { FITNESS_INCLUDE, fitnessOf } from '../equipment/equipment.service';
import { chileToday } from '../equipment/fitness';
import { activeAuthorizationWhere, assertAuthorized } from '../personnel/personnel.service';
import type { AssignDto, ReviewDto, RunDataDto, RunQueryDto, RunReasonDto } from './test-runs.dto';

type RunStatus = 'PENDIENTE' | 'EN_PROCESO' | 'REGISTRADO' | 'APROBADO' | 'RECHAZADO' | 'ANULADO';
const DETAIL = {
  sample: {
    select: {
      id: true,
      code: true,
      description: true,
      clientReference: true,
      status: true,
      client: { select: { id: true, legalName: true } },
      sampleType: { select: { name: true } },
      workOrder: { select: { id: true, folio: true } },
    },
  },
  methodVersion: {
    select: {
      id: true,
      number: true,
      definition: true,
      method: { select: { id: true, code: true, name: true, normReference: true, area: true } },
    },
  },
  assignedTo: { select: { id: true, fullName: true } },
  performedBy: { select: { id: true, fullName: true } },
  reviewedBy: { select: { id: true, fullName: true } },
  results: { orderBy: { key: 'asc' } },
  supersedes: { select: { id: true, code: true } },
  supersededBy: { select: { id: true, code: true } },
  equipmentUsed: {
    select: {
      calibrationDueAt: true,
      verificationDueAt: true,
      equipment: { select: { id: true, code: true, name: true, category: true } },
      calibration: { select: { id: true, certificateNumber: true } },
    },
  },
} satisfies Prisma.TestRunInclude;

@Injectable()
export class TestRunsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(q: RunQueryDto, ctx: ActionContext) {
    const where: Prisma.TestRunWhereInput = {
      AND: [
        runScope(ctx.actor, 'ensayos:ver') ?? NONE,
        {
          status: q.status,
          sampleId: q.sampleId,
          ...(q.methodId ? { methodVersion: { methodId: q.methodId } } : {}),
          ...(q.mine === 'true' ? { assignedToId: ctx.actor.id } : {}),
          ...(q.q
            ? {
                OR: [
                  { code: { contains: q.q, mode: 'insensitive' } },
                  { sample: { code: { contains: q.q, mode: 'insensitive' } } },
                  { methodVersion: { method: { name: { contains: q.q, mode: 'insensitive' } } } },
                ],
              }
            : {}),
        },
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.testRun.findMany({
        where,
        orderBy: orderBy(q.sort, ['code', 'createdAt', 'status', 'recordedAt'] as const, {
          createdAt: 'desc',
        }),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          sample: { select: { id: true, code: true, client: { select: { legalName: true } } } },
          methodVersion: {
            select: { number: true, method: { select: { code: true, name: true } } },
          },
          assignedTo: { select: { id: true, fullName: true } },
          performedBy: { select: { id: true, fullName: true } },
        },
      }),
      this.prisma.testRun.count({ where }),
    ]);
    return paginate(rows, total, q);
  }

  /** Resultados aprobados vigentes: un aprobado deja de figurar cuando su corrección se aprueba. */
  async approvedResults(q: RunQueryDto, ctx: ActionContext) {
    const where: Prisma.TestRunWhereInput = {
      AND: [
        runScope(ctx.actor, 'resultados:ver') ?? NONE,
        {
          status: 'APROBADO',
          // Un resultado aprobado sigue vigente hasta que su corrección sea aprobada.
          OR: [{ supersededBy: { is: null } }, { supersededBy: { status: { not: 'APROBADO' } } }],
          sampleId: q.sampleId,
          ...(q.methodId ? { methodVersion: { methodId: q.methodId } } : {}),
        },
        q.q
          ? {
              OR: [
                { code: { contains: q.q, mode: 'insensitive' } },
                { sample: { code: { contains: q.q, mode: 'insensitive' } } },
                { sample: { client: { legalName: { contains: q.q, mode: 'insensitive' } } } },
              ],
            }
          : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.testRun.findMany({
        where,
        orderBy: orderBy(q.sort, ['code', 'reviewedAt'] as const, { reviewedAt: 'desc' }),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          sample: {
            select: {
              id: true,
              code: true,
              clientReference: true,
              client: { select: { legalName: true } },
              workOrder: { select: { id: true, folio: true } },
            },
          },
          methodVersion: {
            select: {
              number: true,
              method: { select: { code: true, name: true, normReference: true } },
            },
          },
          performedBy: { select: { id: true, fullName: true } },
          reviewedBy: { select: { id: true, fullName: true } },
          results: { where: { reported: true }, orderBy: { key: 'asc' } },
        },
      }),
      this.prisma.testRun.count({ where }),
    ]);
    return paginate(rows, total, q);
  }

  async get(id: string, ctx: ActionContext) {
    const r = await this.prisma.testRun.findFirst({
      where: { AND: [{ id }, runScope(ctx.actor, 'ensayos:ver') ?? NONE] },
      include: DETAIL,
    });
    if (!r) throw new NotFoundException('Ensayo no encontrado');
    return r;
  }

  private async lock(
    tx: Tx,
    id: string,
    version: number,
    ctx: ActionContext,
    code: PermissionCode,
    allowed: RunStatus[],
  ) {
    await tx.$executeRaw`SELECT 1 FROM test_runs WHERE id = ${id}::uuid FOR UPDATE`;
    const r = await tx.testRun.findFirst({
      where: { AND: [{ id }, runScope(ctx.actor, code) ?? NONE] },
      include: { methodVersion: true, sample: true, supersededBy: { select: { id: true } } },
    });
    if (!r) throw new NotFoundException('Ensayo no encontrado');
    if (r.version !== version) throw new ConcurrencyError();
    if (!allowed.includes(r.status))
      throw new BusinessError(
        'ESTADO_INVALIDO',
        `Operación no permitida con el ensayo en estado ${r.status}`,
      );
    return r;
  }

  private detail(tx: Tx, id: string) {
    return tx.testRun.findUniqueOrThrow({ where: { id }, include: DETAIL });
  }

  /** Usuarios internos activos con permiso para registrar resultados (candidatos a asignación). */
  async assignees(methodId?: string) {
    const users = await this.prisma.user.findMany({
      where: {
        status: 'ACTIVO',
        type: 'INTERNO',
        roles: {
          some: {
            role: {
              active: true,
              permissions: { some: { permission: { code: 'resultados:editar' } } },
            },
          },
        },
      },
      select: {
        id: true,
        fullName: true,
        branches: { select: { branch: { select: { name: true } } } },
      },
      orderBy: { fullName: 'asc' },
    });
    const authorized = new Set<string>();
    if (methodId) {
      const today = chileToday();
      const rows = await this.prisma.personnelAuthorization.findMany({
        where: {
          ...activeAuthorizationWhere('', methodId, today),
          userId: { in: users.map((u) => u.id) },
        },
        select: { userId: true },
      });
      rows.forEach((r) => authorized.add(r.userId));
    }
    return users.map((u) => ({
      id: u.id,
      fullName: u.fullName,
      branches: u.branches.map((b) => b.branch.name),
      ...(methodId ? { authorized: authorized.has(u.id) } : {}),
    }));
  }

  /** Equipos en uso (no dados de baja) con su aptitud calculada a hoy. */
  async equipmentOptions() {
    const today = chileToday();
    const list = await this.prisma.equipment.findMany({
      where: { status: { not: 'DADO_DE_BAJA' } },
      include: FITNESS_INCLUDE,
      orderBy: [{ category: 'asc' }, { code: 'asc' }],
    });
    return list.map((e) => ({
      id: e.id,
      code: e.code,
      name: e.name,
      category: e.category,
      fitness: fitnessOf(e, today),
    }));
  }

  /**
   * Reemplaza los equipos del ensayo. Al registrar para revisión cada equipo debe estar apto;
   * se guarda la calibración vigente y los vencimientos como evidencia para el informe.
   */
  private async setEquipment(tx: Tx, runId: string, ids: string[] | undefined, strict: boolean) {
    if (ids === undefined) {
      if (!strict) return;
      ids = (await tx.testRunEquipment.findMany({ where: { testRunId: runId } })).map(
        (x) => x.equipmentId,
      );
    }
    const unique = [...new Set(ids)];
    const list = await tx.equipment.findMany({
      where: { id: { in: unique } },
      include: FITNESS_INCLUDE,
    });
    if (list.length !== unique.length)
      throw new BusinessError('EQUIPO_INVALIDO', 'Uno o más equipos no existen');
    const today = chileToday();
    const rows = list.map((e) => {
      const f = fitnessOf(e, today);
      if (strict && !f.apto)
        throw new BusinessError(
          'EQUIPO_NO_APTO',
          `El equipo ${e.code} no está apto: ${f.motivos.join('; ')}`,
        );
      return {
        testRunId: runId,
        equipmentId: e.id,
        calibrationId: f.calibrationId,
        calibrationDueAt: f.calibrationDueAt,
        verificationDueAt: f.verificationDueAt,
      };
    });
    await tx.testRunEquipment.deleteMany({ where: { testRunId: runId } });
    if (rows.length) await tx.testRunEquipment.createMany({ data: rows });
  }

  async assign(id: string, dto: AssignDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, id, dto.version, ctx, 'ensayos:editar', [
        'PENDIENTE',
        'EN_PROCESO',
        'RECHAZADO',
      ]);
      if (dto.assignedToId) {
        const u = await tx.user.findUnique({
          where: { id: dto.assignedToId },
          include: {
            roles: {
              include: { role: { include: { permissions: { include: { permission: true } } } } },
            },
          },
        });
        if (!u || u.status !== 'ACTIVO' || u.type !== 'INTERNO')
          throw new BusinessError('RESPONSABLE_INVALIDO', 'Usuario inexistente o inactivo');
        const canRecord = u.roles.some(
          (ur) =>
            ur.role.active &&
            ur.role.permissions.some((rp) => rp.permission.code === 'resultados:editar'),
        );
        if (!canRecord)
          throw new BusinessError(
            'SIN_PERMISO_REGISTRO',
            'El usuario no tiene permiso para registrar resultados',
          );
        await assertAuthorized(tx, u.id, r.methodVersion.methodId, 'La persona asignada');
      }
      await tx.testRun.update({
        where: { id },
        data: { assignedToId: dto.assignedToId, version: { increment: 1 } },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'ensayos',
          action: 'asignar',
          entity: 'TestRun',
          entityId: id,
          before: { assignedToId: r.assignedToId },
          after: { assignedToId: dto.assignedToId },
        },
        tx,
      );
      return this.detail(tx, id);
    });
  }

  /** Guarda datos (borrador) o los registra para revisión; al registrar se calcula con la versión exacta del método. */
  async saveData(id: string, dto: RunDataDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, id, dto.version, ctx, 'resultados:editar', [
        'PENDIENTE',
        'EN_PROCESO',
        'RECHAZADO',
      ]);
      if (['ANULADA', 'DESCARTADA'].includes(r.sample.status))
        throw new BusinessError('ESTADO_INVALIDO', 'La muestra fue dada de baja');
      const def = r.methodVersion.definition as unknown as CalculationDef;
      const allowedKeys = new Set(def.inputs.map((i) => i.key));
      const inputs: Record<string, string> = {};
      for (const [k, v] of Object.entries(dto.inputs)) {
        if (!allowedKeys.has(k))
          throw new BusinessError('DATO_DESCONOCIDO', `«${k}» no es un dato del método`);
        const s = String(v ?? '').trim();
        if (s !== '' && !/^-?\d{1,15}(\.\d{1,10})?$/.test(s))
          throw new BusinessError('DATO_INVALIDO', `«${k}» debe ser numérico con punto decimal`);
        if (s !== '') inputs[k] = s;
      }
      const data: Prisma.TestRunUpdateInput = {
        inputs,
        conditions: dto.conditions ?? null,
        observations: dto.observations ?? null,
        status: 'EN_PROCESO',
        version: { increment: 1 },
      };
      if (!r.startedAt) {
        data.startedAt = new Date();
        if (r.sample.status === 'RECIBIDA') {
          await tx.sample.update({
            where: { id: r.sampleId },
            data: { status: 'EN_ENSAYO', version: { increment: 1 } },
          });
          await tx.sampleEvent.create({
            data: {
              sampleId: r.sampleId,
              type: 'INICIO_ENSAYO',
              notes: `Inicio de ${r.code}`,
              userId: ctx.actor.id,
            },
          });
        }
      }
      await tx.testResult.deleteMany({ where: { testRunId: id } });
      if (dto.submit) await assertAuthorized(tx, ctx.actor.id, r.methodVersion.methodId, 'Usted');
      await this.setEquipment(tx, id, dto.equipmentIds, !!dto.submit);
      if (dto.submit) {
        let calc;
        try {
          calc = calculate(def, inputs);
        } catch (e) {
          throw new BusinessError('CALCULO_INVALIDO', (e as Error).message);
        }
        data.status = 'REGISTRADO';
        data.recordedAt = new Date();
        data.performedBy = { connect: { id: ctx.actor.id } };
        data.trace = calc.trace as never;
        data.reviewNote = null;
        await tx.testResult.createMany({
          data: def.outputs.map((o) => ({
            testRunId: id,
            key: o.key,
            label: o.label,
            unit: o.unit ?? null,
            value: calc.results[o.key],
            decimals: o.decimals,
            reported: o.reported !== false,
          })),
        });
      } else data.trace = Prisma.DbNull;
      await tx.testRun.update({ where: { id }, data });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'resultados',
          action: dto.submit ? 'registrar' : 'editar',
          entity: 'TestRun',
          entityId: id,
          before: { status: r.status, inputs: r.inputs },
          after: { status: data.status, inputs },
        },
        tx,
      );
      return this.detail(tx, id);
    });
  }

  /** Revisión independiente: quien aprueba no puede ser quien ejecutó el ensayo. */
  async approve(id: string, dto: ReviewDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, id, dto.version, ctx, 'resultados:aprobar', ['REGISTRADO']);
      if (r.performedById === ctx.actor.id)
        throw new ForbiddenException(
          'La revisión debe hacerla una persona distinta de quien ejecutó el ensayo',
        );
      await tx.testRun.update({
        where: { id },
        data: {
          status: 'APROBADO',
          reviewedById: ctx.actor.id,
          reviewedAt: new Date(),
          reviewNote: dto.note ?? null,
          version: { increment: 1 },
        },
      });
      await this.refreshSample(tx, r.sampleId, ctx);
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'resultados',
          action: 'aprobar',
          entity: 'TestRun',
          entityId: id,
          before: { status: 'REGISTRADO' },
          after: { status: 'APROBADO' },
          reason: dto.note ?? null,
        },
        tx,
      );
      return this.detail(tx, id);
    });
  }

  async reject(id: string, dto: RunReasonDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, id, dto.version, ctx, 'resultados:aprobar', ['REGISTRADO']);
      if (r.performedById === ctx.actor.id)
        throw new ForbiddenException(
          'La revisión debe hacerla una persona distinta de quien ejecutó el ensayo',
        );
      await tx.testRun.update({
        where: { id },
        data: {
          status: 'RECHAZADO',
          reviewedById: ctx.actor.id,
          reviewedAt: new Date(),
          reviewNote: dto.reason,
          version: { increment: 1 },
        },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'resultados',
          action: 'rechazar',
          entity: 'TestRun',
          entityId: id,
          before: { status: 'REGISTRADO' },
          after: { status: 'RECHAZADO' },
          reason: dto.reason,
        },
        tx,
      );
      return this.detail(tx, id);
    });
  }

  async cancel(id: string, dto: RunReasonDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, id, dto.version, ctx, 'ensayos:anular', [
        'PENDIENTE',
        'EN_PROCESO',
        'REGISTRADO',
        'RECHAZADO',
      ]);
      await tx.testRun.update({
        where: { id },
        data: {
          status: 'ANULADO',
          observations: [r.observations, `Anulado: ${dto.reason}`].filter(Boolean).join('\n'),
          version: { increment: 1 },
        },
      });
      await this.refreshSample(tx, r.sampleId, ctx);
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'ensayos',
          action: 'anular',
          entity: 'TestRun',
          entityId: id,
          before: { status: r.status },
          after: { status: 'ANULADO' },
          reason: dto.reason,
        },
        tx,
      );
      return this.detail(tx, id);
    });
  }

  /**
   * Corrección de un ensayo aprobado: el original se conserva intacto y se crea un nuevo ensayo
   * que lo reemplaza (con los datos originales precargados), sujeto a nueva revisión.
   */
  async correct(id: string, dto: RunReasonDto, ctx: ActionContext) {
    if (!hasPermission(ctx.actor.grants, 'ensayos:editar', 'global'))
      throw new ForbiddenException(
        'Registrar una corrección requiere permiso de edición de ensayos global',
      );
    return this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, id, dto.version, ctx, 'ensayos:ver', ['APROBADO']);
      if (r.supersededBy)
        throw new BusinessError('YA_CORREGIDO', 'Este ensayo ya tiene una corrección');
      const code = await nextFolio(tx, 'E');
      const created = await tx.testRun.create({
        data: {
          code,
          sampleId: r.sampleId,
          methodVersionId: r.methodVersionId,
          supersedesId: r.id,
          assignedToId: r.performedById,
          inputs: r.inputs ?? undefined,
          conditions: r.conditions,
          observations: `Corrección de ${r.code}: ${dto.reason}`,
          createdById: ctx.actor.id,
        },
      });
      const eq = await tx.testRunEquipment.findMany({ where: { testRunId: r.id } });
      if (eq.length)
        await tx.testRunEquipment.createMany({
          data: eq.map((x) => ({ ...x, testRunId: created.id })),
        });
      if (r.sample.status === 'ENSAYADA')
        await tx.sample.update({
          where: { id: r.sampleId },
          data: { status: 'EN_ENSAYO', version: { increment: 1 } },
        });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'resultados',
          action: 'corregir',
          entity: 'TestRun',
          entityId: r.id,
          after: { correction: created.code },
          reason: dto.reason,
        },
        tx,
      );
      return this.detail(tx, created.id);
    });
  }

  /** La muestra queda ENSAYADA cuando todos sus ensayos están aprobados o anulados. */
  private async refreshSample(tx: Tx, sampleId: string, ctx: ActionContext) {
    const open = await tx.testRun.count({
      where: { sampleId, status: { notIn: ['APROBADO', 'ANULADO'] } },
    });
    const s = await tx.sample.findUniqueOrThrow({ where: { id: sampleId } });
    if (open === 0 && s.status === 'EN_ENSAYO') {
      await tx.sample.update({
        where: { id: sampleId },
        data: { status: 'ENSAYADA', version: { increment: 1 } },
      });
      await tx.sampleEvent.create({
        data: {
          sampleId,
          type: 'FIN_ENSAYO',
          notes: 'Todos los ensayos aprobados o anulados',
          userId: ctx.actor.id,
        },
      });
    }
  }
}
