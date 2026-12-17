import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service';
import { BusinessError, ConcurrencyError } from '../../common/http/errors';
import { orderBy, paginate } from '../../common/http/pagination';
import { auditBase, type ActionContext } from '../../common/http/action-context';
import { nextFolio } from '../../common/sequences';
import { AuditService } from '../audit/audit.service';
import { chileToday } from '../equipment/fitness';
import type { AcceptRequestDto, ReasonDto, RequestQueryDto, ServiceRequestDto } from './portal.dto';

const person = { select: { id: true, fullName: true } } as const;
export const REQUEST_INCLUDE = {
  client: { select: { id: true, legalName: true, rut: true } },
  project: { select: { id: true, code: true, name: true } },
  quotation: { select: { id: true, folio: true, status: true } },
  createdBy: { select: { id: true, fullName: true, email: true } },
  reviewedBy: person,
} satisfies Prisma.ServiceRequestInclude;

/** Solicitudes de servicio: las crea el cliente en el portal y las revisa el laboratorio. */
@Injectable()
export class ServiceRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(q: RequestQueryDto, clientId?: string) {
    const where: Prisma.ServiceRequestWhereInput = {
      clientId: clientId ?? q.clientId,
      status: q.status,
      ...(q.q
        ? {
            OR: [
              { code: { contains: q.q, mode: 'insensitive' } },
              { title: { contains: q.q, mode: 'insensitive' } },
              { client: { legalName: { contains: q.q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.serviceRequest.findMany({
        where,
        orderBy: orderBy(q.sort, ['code', 'createdAt', 'status', 'desiredDate'] as const, {
          createdAt: 'desc',
        }),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: REQUEST_INCLUDE,
      }),
      this.prisma.serviceRequest.count({ where }),
    ]);
    return paginate(rows, total, q);
  }

  async get(id: string, clientId?: string) {
    const r = await this.prisma.serviceRequest.findFirst({
      where: { id, clientId },
      include: REQUEST_INCLUDE,
    });
    if (!r) throw new NotFoundException('Solicitud no encontrada');
    return r;
  }

  async create(clientId: string, dto: ServiceRequestDto, ctx: ActionContext) {
    const desiredDate = dto.desiredDate ? new Date(`${dto.desiredDate}T00:00:00.000Z`) : null;
    if (desiredDate && desiredDate < chileToday())
      throw new BusinessError('FECHA_INVALIDA', 'La fecha deseada no puede ser anterior a hoy');
    return this.prisma.$transaction(async (tx) => {
      if (dto.projectId) {
        const p = await tx.project.findFirst({ where: { id: dto.projectId, clientId } });
        if (!p) throw new BusinessError('OBRA_INVALIDA', 'La obra no pertenece a su organización');
      }
      const r = await tx.serviceRequest.create({
        data: {
          code: await nextFolio(tx, 'SOL'),
          clientId,
          projectId: dto.projectId ?? null,
          title: dto.title,
          description: dto.description,
          sampleEstimate: dto.sampleEstimate ?? null,
          desiredDate,
          siteAddress: dto.siteAddress ?? null,
          contactPhone: dto.contactPhone ?? null,
          createdById: ctx.actor.id,
        },
        include: REQUEST_INCLUDE,
      });
      await this.record(tx, ctx, 'crear', r.id, { after: { code: r.code, title: r.title } });
      return r;
    });
  }

  private async lock(tx: Tx, id: string, version: number, allowed: string[], clientId?: string) {
    await tx.$executeRaw`SELECT 1 FROM service_requests WHERE id = ${id}::uuid FOR UPDATE`;
    const r = await tx.serviceRequest.findFirst({ where: { id, clientId } });
    if (!r) throw new NotFoundException('Solicitud no encontrada');
    if (r.version !== version) throw new ConcurrencyError();
    if (!allowed.includes(r.status))
      throw new BusinessError(
        'ESTADO_INVALIDO',
        `Operación no permitida con la solicitud en estado ${r.status}`,
      );
    return r;
  }

  private record(
    tx: Tx,
    ctx: ActionContext,
    action: string,
    id: string,
    extra: { before?: object; after?: object; reason?: string } = {},
  ) {
    return this.audit.record(
      {
        ...auditBase(ctx),
        module: 'solicitudes',
        action,
        entity: 'service_request',
        entityId: id,
        ...extra,
      },
      tx,
    );
  }

  /** El cliente retira su solicitud mientras el laboratorio no la haya resuelto. */
  async cancel(id: string, clientId: string, dto: ReasonDto, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, id, dto.version, ['RECIBIDA', 'EN_REVISION'], clientId);
      await tx.serviceRequest.update({
        where: { id },
        data: { status: 'ANULADA', cancelReason: dto.reason, version: { increment: 1 } },
      });
      await this.record(tx, ctx, 'anular', id, {
        reason: dto.reason,
        before: { status: r.status },
      });
    });
    return this.get(id, clientId);
  }

  /** El laboratorio toma la solicitud para revisarla. */
  async review(id: string, version: number, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, id, version, ['RECIBIDA']);
      await tx.serviceRequest.update({
        where: { id },
        data: { status: 'EN_REVISION', reviewedById: ctx.actor.id, version: { increment: 1 } },
      });
      await this.record(tx, ctx, 'revisar', id);
    });
    return this.get(id);
  }

  async accept(id: string, dto: AcceptRequestDto, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, id, dto.version, ['RECIBIDA', 'EN_REVISION']);
      if (dto.quotationId) {
        const qt = await tx.quotation.findUnique({ where: { id: dto.quotationId } });
        if (!qt || qt.clientId !== r.clientId)
          throw new BusinessError(
            'COTIZACION_INVALIDA',
            'La cotización no pertenece al cliente de la solicitud',
          );
      }
      await tx.serviceRequest.update({
        where: { id },
        data: {
          status: 'ACEPTADA',
          responseNote: dto.note ?? null,
          quotationId: dto.quotationId ?? null,
          reviewedById: ctx.actor.id,
          reviewedAt: new Date(),
          version: { increment: 1 },
        },
      });
      await this.record(tx, ctx, 'aceptar', id, {
        after: { code: r.code, quotationId: dto.quotationId ?? null },
      });
    });
    return this.get(id);
  }

  async reject(id: string, dto: ReasonDto, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, id, dto.version, ['RECIBIDA', 'EN_REVISION']);
      await tx.serviceRequest.update({
        where: { id },
        data: {
          status: 'RECHAZADA',
          responseNote: dto.reason,
          reviewedById: ctx.actor.id,
          reviewedAt: new Date(),
          version: { increment: 1 },
        },
      });
      await this.record(tx, ctx, 'rechazar', id, { reason: dto.reason, after: { code: r.code } });
    });
    return this.get(id);
  }
}
