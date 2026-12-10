import { Injectable, NotFoundException } from '@nestjs/common';
import { normalizeRut } from '@atylab/validation';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ConcurrencyError } from '../../common/http/errors';
import { orderBy, paginate } from '../../common/http/pagination';
import { auditBase, type ActionContext } from '../../common/http/action-context';
import { AuditService } from '../audit/audit.service';
import type { ClientQueryDto, ContactDto, CreateClientDto, UpdateClientDto } from './clients.dto';

@Injectable()
export class ClientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(q: ClientQueryDto) {
    const where: Prisma.ClientWhereInput = {
      status: q.status,
      region: q.region,
      ...(q.q
        ? {
            OR: [
              { legalName: { contains: q.q, mode: 'insensitive' } },
              { tradeName: { contains: q.q, mode: 'insensitive' } },
              { rut: { contains: q.q.replace(/\./g, '') } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.client.findMany({
        where,
        orderBy: orderBy(q.sort, ['legalName', 'createdAt', 'rut', 'region'] as const, {
          legalName: 'asc',
        }),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          _count: { select: { projects: true, quotations: true, workOrders: true } },
          contacts: { where: { isPrimary: true, active: true }, take: 1 },
        },
      }),
      this.prisma.client.count({ where }),
    ]);
    return paginate(rows, total, q);
  }

  async get(id: string) {
    const client = await this.prisma.client.findUnique({
      where: { id },
      include: {
        contacts: { orderBy: [{ isPrimary: 'desc' }, { fullName: 'asc' }] },
        _count: { select: { projects: true, quotations: true, workOrders: true, invoices: true } },
      },
    });
    if (!client) throw new NotFoundException('Cliente no encontrado');
    return client;
  }

  /** Crea el cliente y su organización (base del aislamiento del futuro portal de clientes). */
  async create(dto: CreateClientDto, ctx: ActionContext) {
    const rut = normalizeRut(dto.rut);
    return this.prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: { kind: 'CLIENTE', rut, legalName: dto.legalName, tradeName: dto.tradeName ?? null },
      });
      const client = await tx.client.create({
        data: { ...dto, rut, organizationId: org.id, createdById: ctx.actor.id },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'clientes',
          action: 'crear',
          entity: 'Client',
          entityId: client.id,
          after: client,
        },
        tx,
      );
      return client;
    });
  }

  async update(id: string, dto: UpdateClientDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.client.findUnique({ where: { id } });
      if (!before) throw new NotFoundException('Cliente no encontrado');
      const { version, ...changes } = dto;
      const rut = changes.rut ? normalizeRut(changes.rut) : undefined;
      const r = await tx.client.updateMany({
        where: { id, version },
        data: { ...changes, rut, version: { increment: 1 } },
      });
      if (r.count !== 1) throw new ConcurrencyError();
      const after = await tx.client.findUniqueOrThrow({ where: { id } });
      await tx.organization.update({
        where: { id: after.organizationId },
        data: {
          rut: after.rut,
          legalName: after.legalName,
          tradeName: after.tradeName,
          active: after.status === 'ACTIVO',
        },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'clientes',
          action: 'editar',
          entity: 'Client',
          entityId: id,
          before,
          after,
        },
        tx,
      );
      return after;
    });
  }

  async addContact(clientId: string, dto: ContactDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      await this.get(clientId);
      if (dto.isPrimary)
        await tx.clientContact.updateMany({ where: { clientId }, data: { isPrimary: false } });
      const contact = await tx.clientContact.create({ data: { ...dto, clientId } });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'clientes',
          action: 'crear_contacto',
          entity: 'ClientContact',
          entityId: contact.id,
          after: contact,
        },
        tx,
      );
      return contact;
    });
  }

  async updateContact(clientId: string, contactId: string, dto: ContactDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.clientContact.findFirst({ where: { id: contactId, clientId } });
      if (!before) throw new NotFoundException('Contacto no encontrado');
      if (dto.isPrimary)
        await tx.clientContact.updateMany({
          where: { clientId, id: { not: contactId } },
          data: { isPrimary: false },
        });
      const after = await tx.clientContact.update({ where: { id: contactId }, data: dto });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'clientes',
          action: 'editar_contacto',
          entity: 'ClientContact',
          entityId: contactId,
          before,
          after,
        },
        tx,
      );
      return after;
    });
  }

  /** Historial comercial: cotizaciones, órdenes, documentos de cobro y cambios registrados. */
  async history(id: string) {
    await this.get(id);
    const [quotations, workOrders, invoices, events] = await Promise.all([
      this.prisma.quotation.findMany({
        where: { clientId: id },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: {
          id: true,
          folio: true,
          status: true,
          createdAt: true,
          versions: { orderBy: { number: 'desc' }, take: 1, select: { total: true, number: true } },
        },
      }),
      this.prisma.workOrder.findMany({
        where: { clientId: id },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: { id: true, folio: true, status: true, createdAt: true, net: true },
      }),
      this.prisma.invoice.findMany({
        where: { clientId: id },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: {
          id: true,
          folio: true,
          status: true,
          total: true,
          paid: true,
          issueDate: true,
          dueDate: true,
        },
      }),
      this.prisma.auditLog.findMany({
        where: { OR: [{ entity: 'Client', entityId: id }] },
        orderBy: { occurredAt: 'desc' },
        take: 50,
        select: {
          id: true,
          occurredAt: true,
          action: true,
          reason: true,
          user: { select: { fullName: true } },
        },
      }),
    ]);
    return { quotations, workOrders, invoices, events };
  }
}
