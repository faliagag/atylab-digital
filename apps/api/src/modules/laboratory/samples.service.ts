import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service';
import { BusinessError, ConcurrencyError } from '../../common/http/errors';
import { orderBy, paginate } from '../../common/http/pagination';
import { auditBase, type ActionContext } from '../../common/http/action-context';
import { nextFolio } from '../../common/sequences';
import { AuditService } from '../audit/audit.service';
import { NONE, sampleScope } from './scope';
import type {
  AddTestsDto,
  ReceiveSampleDto,
  SampleEventDto,
  SampleQueryDto,
  SampleReasonDto,
} from './samples.dto';

const RECEIVABLE_WO = ['APROBADA', 'EN_EJECUCION'];
const DETAIL = {
  workOrder: { select: { id: true, folio: true, status: true } },
  workOrderItem: { select: { id: true, position: true, description: true } },
  client: { select: { id: true, legalName: true, rut: true } },
  project: { select: { id: true, code: true, name: true } },
  branch: { select: { id: true, name: true } },
  sampleType: { select: { id: true, code: true, name: true, material: true } },
  receivedBy: { select: { id: true, fullName: true } },
  events: { orderBy: { occurredAt: 'asc' }, include: { user: { select: { fullName: true } } } },
  testRuns: {
    orderBy: { createdAt: 'asc' },
    include: {
      methodVersion: {
        select: {
          id: true,
          number: true,
          method: { select: { id: true, code: true, name: true, normReference: true } },
        },
      },
      assignedTo: { select: { id: true, fullName: true } },
      performedBy: { select: { id: true, fullName: true } },
      reviewedBy: { select: { id: true, fullName: true } },
      results: { orderBy: { key: 'asc' } },
      supersededBy: { select: { id: true, code: true } },
    },
  },
} satisfies Prisma.SampleInclude;

@Injectable()
export class SamplesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(q: SampleQueryDto, ctx: ActionContext) {
    const where: Prisma.SampleWhereInput = {
      AND: [
        sampleScope(ctx.actor) ?? NONE,
        {
          workOrderId: q.workOrderId,
          clientId: q.clientId,
          sampleTypeId: q.sampleTypeId,
          status: q.status,
          ...(q.q
            ? {
                OR: [
                  { code: { contains: q.q, mode: 'insensitive' } },
                  { description: { contains: q.q, mode: 'insensitive' } },
                  { clientReference: { contains: q.q, mode: 'insensitive' } },
                  { client: { legalName: { contains: q.q, mode: 'insensitive' } } },
                ],
              }
            : {}),
        },
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.sample.findMany({
        where,
        orderBy: orderBy(q.sort, ['code', 'receivedAt', 'status'] as const, { receivedAt: 'desc' }),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          client: { select: { id: true, legalName: true } },
          workOrder: { select: { id: true, folio: true } },
          sampleType: { select: { id: true, name: true } },
          _count: { select: { testRuns: true } },
        },
      }),
      this.prisma.sample.count({ where }),
    ]);
    return paginate(rows, total, q);
  }

  async get(id: string, ctx: ActionContext) {
    const s = await this.prisma.sample.findFirst({
      where: { AND: [{ id }, sampleScope(ctx.actor) ?? NONE] },
      include: DETAIL,
    });
    if (!s) throw new NotFoundException('Muestra no encontrada');
    return s;
  }

  /** Crea ensayos pendientes con la versión vigente de cada método. */
  private async createRuns(tx: Tx, sampleId: string, methodIds: string[], ctx: ActionContext) {
    const unique = [...new Set(methodIds)];
    const created = [];
    for (const methodId of unique) {
      const v = await tx.testMethodVersion.findFirst({
        where: { methodId, status: 'VIGENTE', method: { active: true } },
        include: { method: { select: { code: true } } },
      });
      if (!v)
        throw new BusinessError(
          'METODO_SIN_VERSION_VIGENTE',
          'Uno de los métodos no tiene versión vigente o está inactivo',
        );
      const code = await nextFolio(tx, 'E');
      created.push(
        await tx.testRun.create({
          data: { code, sampleId, methodVersionId: v.id, createdById: ctx.actor.id },
        }),
      );
    }
    return created;
  }

  async receive(dto: ReceiveSampleDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const wo = await tx.workOrder.findUnique({ where: { id: dto.workOrderId } });
      if (!wo) throw new BusinessError('OT_INVALIDA', 'Orden de trabajo inexistente');
      if (!RECEIVABLE_WO.includes(wo.status))
        throw new BusinessError(
          'OT_NO_RECEPCIONABLE',
          'Sólo se reciben muestras de OT aprobadas o en ejecución',
        );
      if (ctx.scope === 'sucursal' && wo.branchId && !ctx.actor.branchIds.includes(wo.branchId))
        throw new ForbiddenException('La OT pertenece a otra sucursal');
      if (dto.workOrderItemId) {
        const it = await tx.workOrderItem.findUnique({ where: { id: dto.workOrderItemId } });
        if (!it || it.workOrderId !== wo.id)
          throw new BusinessError('ITEM_INVALIDO', 'El ítem no pertenece a la OT');
      }
      const type = await tx.sampleType.findUnique({ where: { id: dto.sampleTypeId } });
      if (!type || !type.active)
        throw new BusinessError('TIPO_INVALIDO', 'Tipo de muestra inexistente o inactivo');
      if (dto.samplingDate && new Date(dto.samplingDate) > new Date())
        throw new BusinessError('FECHA_FUTURA', 'La fecha de muestreo no puede ser futura');
      if (dto.condition !== 'ADECUADA' && !dto.conditionNotes)
        throw new BusinessError(
          'OBSERVACION_REQUERIDA',
          'Describa las observaciones de la condición de recepción',
        );
      const code = await nextFolio(tx, 'M');
      const { methodIds, ...data } = dto;
      const sample = await tx.sample.create({
        data: {
          ...data,
          code,
          clientId: wo.clientId,
          projectId: wo.projectId,
          branchId: wo.branchId ?? ctx.actor.branchIds[0] ?? null,
          samplingDate: dto.samplingDate ? new Date(dto.samplingDate) : null,
          receivedAt: new Date(),
          receivedById: ctx.actor.id,
          events: {
            create: {
              type: 'RECEPCION',
              location: dto.storageLocation ?? null,
              notes: dto.conditionNotes ?? null,
              userId: ctx.actor.id,
            },
          },
        },
      });
      const runs = methodIds?.length ? await this.createRuns(tx, sample.id, methodIds, ctx) : [];
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'muestras',
          action: 'crear',
          entity: 'Sample',
          entityId: sample.id,
          after: { ...sample, testRuns: runs.map((r) => r.code) },
        },
        tx,
      );
      return tx.sample.findUniqueOrThrow({ where: { id: sample.id }, include: DETAIL });
    });
  }

  private async lock(
    tx: Tx,
    id: string,
    version: number,
    ctx: ActionContext,
    code: 'muestras:editar' | 'muestras:anular',
  ) {
    await tx.$executeRaw`SELECT 1 FROM samples WHERE id = ${id}::uuid FOR UPDATE`;
    const s = await tx.sample.findFirst({
      where: { AND: [{ id }, sampleScope(ctx.actor, code) ?? NONE] },
      include: { testRuns: { select: { status: true, supersededBy: { select: { id: true } } } } },
    });
    if (!s) throw new NotFoundException('Muestra no encontrada');
    if (s.version !== version) throw new ConcurrencyError();
    return s;
  }

  async addTests(id: string, dto: AddTestsDto & { version: number }, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const s = await this.lock(tx, id, dto.version, ctx, 'muestras:editar');
      if (!['RECIBIDA', 'EN_ENSAYO', 'ENSAYADA'].includes(s.status))
        throw new BusinessError('ESTADO_INVALIDO', 'La muestra no admite nuevos ensayos');
      const runs = await this.createRuns(tx, id, dto.methodIds, ctx);
      await tx.sample.update({
        where: { id },
        data: {
          status: s.status === 'ENSAYADA' ? 'EN_ENSAYO' : s.status,
          version: { increment: 1 },
        },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'muestras',
          action: 'editar',
          entity: 'Sample',
          entityId: id,
          after: { addedTests: runs.map((r) => r.code) },
        },
        tx,
      );
      return tx.sample.findUniqueOrThrow({ where: { id }, include: DETAIL });
    });
  }

  async addEvent(id: string, dto: SampleEventDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const s = await this.lock(tx, id, dto.version, ctx, 'muestras:editar');
      if (s.status === 'ANULADA' || s.status === 'DESCARTADA')
        throw new BusinessError(
          'ESTADO_INVALIDO',
          'La muestra ya no está en custodia del laboratorio',
        );
      if (dto.type !== 'OBSERVACION' && !dto.location)
        throw new BusinessError('UBICACION_REQUERIDA', 'Indique la nueva ubicación');
      if (dto.type === 'OBSERVACION' && !dto.notes)
        throw new BusinessError('OBSERVACION_REQUERIDA', 'Escriba la observación');
      await tx.sampleEvent.create({
        data: {
          sampleId: id,
          type: dto.type,
          location: dto.location ?? null,
          notes: dto.notes ?? null,
          userId: ctx.actor.id,
        },
      });
      await tx.sample.update({
        where: { id },
        data: {
          ...(dto.location ? { storageLocation: dto.location } : {}),
          version: { increment: 1 },
        },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'muestras',
          action: 'custodia',
          entity: 'Sample',
          entityId: id,
          after: dto,
        },
        tx,
      );
      return tx.sample.findUniqueOrThrow({ where: { id }, include: DETAIL });
    });
  }

  /** Descarte (fin de custodia) cuando no quedan ensayos abiertos. */
  async discard(id: string, dto: SampleReasonDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const s = await this.lock(tx, id, dto.version, ctx, 'muestras:anular');
      if (s.status === 'ANULADA' || s.status === 'DESCARTADA')
        throw new BusinessError('ESTADO_INVALIDO', 'La muestra ya fue dada de baja');
      if (s.testRuns.some((r) => !['APROBADO', 'ANULADO'].includes(r.status)))
        throw new BusinessError('ENSAYOS_ABIERTOS', 'Hay ensayos sin aprobar o anular');
      return this.close(tx, id, 'DESCARTADA', 'DESCARTE', dto.reason, ctx);
    });
  }

  /** Anulación (recepción errónea): no procede si hay ensayos aprobados. */
  async cancel(id: string, dto: SampleReasonDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const s = await this.lock(tx, id, dto.version, ctx, 'muestras:anular');
      if (s.status === 'ANULADA' || s.status === 'DESCARTADA')
        throw new BusinessError('ESTADO_INVALIDO', 'La muestra ya fue dada de baja');
      if (s.testRuns.some((r) => r.status === 'APROBADO'))
        throw new BusinessError(
          'TIENE_RESULTADOS',
          'La muestra tiene resultados aprobados: no se puede anular',
        );
      await tx.testRun.updateMany({
        where: { sampleId: id, status: { notIn: ['APROBADO', 'ANULADO'] } },
        data: {
          status: 'ANULADO',
          observations: `Anulado por anulación de la muestra: ${dto.reason}`,
        },
      });
      return this.close(tx, id, 'ANULADA', 'ANULACION', dto.reason, ctx);
    });
  }

  private async close(
    tx: Tx,
    id: string,
    status: 'ANULADA' | 'DESCARTADA',
    event: 'ANULACION' | 'DESCARTE',
    reason: string,
    ctx: ActionContext,
  ) {
    await tx.sampleEvent.create({
      data: { sampleId: id, type: event, notes: reason, userId: ctx.actor.id },
    });
    await tx.sample.update({ where: { id }, data: { status, version: { increment: 1 } } });
    await this.audit.record(
      {
        ...auditBase(ctx),
        module: 'muestras',
        action: event === 'ANULACION' ? 'anular' : 'descartar',
        entity: 'Sample',
        entityId: id,
        after: { status },
        reason,
      },
      tx,
    );
    return tx.sample.findUniqueOrThrow({ where: { id }, include: DETAIL });
  }
}
