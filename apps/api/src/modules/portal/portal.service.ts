import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { BusinessError } from '../../common/http/errors';
import { paginate } from '../../common/http/pagination';
import { auditBase, type ActionContext } from '../../common/http/action-context';
import { nextFolio } from '../../common/sequences';
import { StorageService } from '../../common/storage/storage.service';
import { AuditService } from '../audit/audit.service';
import { chileToday } from '../equipment/fitness';
import { QuotationsService } from '../quotations/quotations.service';
import { SignaturesService } from '../signatures/signatures.service';
import type {
  PortalComplaintDto,
  PortalDecisionDto,
  PortalQueryDto,
  ReasonDto,
} from './portal.dto';

/** Estados que el cliente ve. Los borradores internos nunca se muestran. */
const QT_VISIBLE = ['ENVIADA', 'APROBADA', 'RECHAZADA', 'CONVERTIDA', 'ANULADA'] as const;
const WO_HIDDEN = ['BORRADOR'] as const;
const REPORT_VISIBLE = ['EMITIDO', 'REEMPLAZADO', 'ANULADO'] as const;

const REPORT_SELECT = {
  id: true,
  code: true,
  revision: true,
  title: true,
  status: true,
  issuedAt: true,
  cancelReason: true,
  verificationCode: true,
  workOrder: { select: { id: true, folio: true, project: { select: { name: true } } } },
  _count: { select: { signatures: { where: { result: 'VALIDA' } } } },
} satisfies Prisma.TestReportSelect;

/**
 * Consultas del portal de clientes. Todo se filtra por el cliente de la organización del
 * usuario: nunca se confía en identificadores de cliente enviados por el navegador.
 */
@Injectable()
export class PortalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly quotations: QuotationsService,
    private readonly signatures: SignaturesService,
  ) {}

  /** Cliente de la organización del usuario (sólo usuarios CLIENTE de clientes activos). */
  async clientOf(ctx: ActionContext) {
    if (ctx.actor.type !== 'CLIENTE')
      throw new ForbiddenException('El portal es sólo para usuarios de clientes');
    const c = await this.prisma.client.findUnique({
      where: { organizationId: ctx.actor.organizationId },
      select: { id: true, legalName: true, rut: true, status: true },
    });
    if (!c || c.status !== 'ACTIVO')
      throw new ForbiddenException('Su organización no tiene acceso activo al portal');
    return c;
  }

  async summary(ctx: ActionContext) {
    const c = await this.clientOf(ctx);
    const [quotes, orders, reports, requests] = await Promise.all([
      this.prisma.quotation.count({ where: { clientId: c.id, status: 'ENVIADA' } }),
      this.prisma.workOrder.count({
        where: { clientId: c.id, status: { in: ['APROBADA', 'EN_EJECUCION', 'EN_REVISION'] } },
      }),
      this.prisma.testReport.count({
        where: { workOrder: { clientId: c.id }, status: 'EMITIDO' },
      }),
      this.prisma.serviceRequest.count({
        where: { clientId: c.id, status: { in: ['RECIBIDA', 'EN_REVISION'] } },
      }),
    ]);
    const latest = await this.prisma.testReport.findMany({
      where: { workOrder: { clientId: c.id }, status: 'EMITIDO' },
      orderBy: { issuedAt: 'desc' },
      take: 5,
      select: REPORT_SELECT,
    });
    return {
      client: { legalName: c.legalName, rut: c.rut },
      quotationsPending: quotes,
      workOrdersActive: orders,
      reportsIssued: reports,
      requestsOpen: requests,
      latestReports: latest,
    };
  }

  projects(ctx: ActionContext) {
    return this.clientOf(ctx).then((c) =>
      this.prisma.project.findMany({
        where: { clientId: c.id, status: { in: ['PLANIFICADA', 'ACTIVA'] } },
        orderBy: { name: 'asc' },
        select: { id: true, code: true, name: true },
      }),
    );
  }

  // ───────────── Cotizaciones ─────────────

  async quotationsList(q: PortalQueryDto, ctx: ActionContext) {
    const c = await this.clientOf(ctx);
    const where: Prisma.QuotationWhereInput = {
      clientId: c.id,
      status: QT_VISIBLE.includes(q.status as never)
        ? (q.status as (typeof QT_VISIBLE)[number])
        : { in: [...QT_VISIBLE] },
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.quotation.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          project: { select: { name: true } },
          versions: { orderBy: { number: 'desc' }, take: 1, select: { number: true, total: true } },
        },
      }),
      this.prisma.quotation.count({ where }),
    ]);
    return paginate(
      rows.map(({ versions, ...r }) => ({ ...r, total: versions[0]?.total ?? null })),
      total,
      q,
    );
  }

  async quotation(id: string, ctx: ActionContext) {
    const c = await this.clientOf(ctx);
    const qt = await this.prisma.quotation.findFirst({
      where: { id, clientId: c.id, status: { in: [...QT_VISIBLE] } },
      include: { project: { select: { name: true } }, contact: { select: { fullName: true } } },
    });
    if (!qt) throw new NotFoundException('Cotización no encontrada');
    const current = await this.prisma.quotationVersion.findUniqueOrThrow({
      where: { quotationId_number: { quotationId: id, number: qt.currentVersion } },
      include: { items: { orderBy: { position: 'asc' } } },
    });
    return {
      ...qt,
      expired: qt.status === 'ENVIADA' && qt.validUntil < chileToday(),
      current: {
        number: current.number,
        subtotal: current.subtotal,
        discountTotal: current.discountTotal,
        net: current.net,
        taxRate: current.taxRate,
        tax: current.tax,
        total: current.total,
        conditions: current.conditions,
        notes: current.notes,
        items: current.items.map((i) => ({
          position: i.position,
          description: i.description,
          unit: i.unit,
          quantity: i.quantity,
          unitPrice: i.unitPrice,
          discountPct: i.discountPct,
          lineTotal: i.lineTotal,
        })),
      },
    };
  }

  /** Aceptación o rechazo por el cliente (queda registrado con su usuario en la bitácora). */
  async decideQuotation(
    id: string,
    decision: 'approve' | 'reject',
    dto: PortalDecisionDto | ReasonDto,
    ctx: ActionContext,
  ) {
    const c = await this.clientOf(ctx);
    const qt = await this.prisma.quotation.findFirst({ where: { id, clientId: c.id } });
    if (!qt) throw new NotFoundException('Cotización no encontrada');
    const asLab = { ...ctx, scope: 'global' as const };
    if (decision === 'approve')
      await this.quotations.approve(
        id,
        { version: dto.version, note: (dto as PortalDecisionDto).note },
        asLab,
      );
    else await this.quotations.reject(id, dto as ReasonDto, asLab);
    return this.quotation(id, ctx);
  }

  // ───────────── Órdenes de trabajo ─────────────

  async workOrders(q: PortalQueryDto, ctx: ActionContext) {
    const c = await this.clientOf(ctx);
    const where: Prisma.WorkOrderWhereInput = {
      clientId: c.id,
      status: { notIn: [...WO_HIDDEN] },
      ...(q.q ? { folio: { contains: q.q, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.workOrder.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        select: {
          id: true,
          folio: true,
          status: true,
          description: true,
          plannedStart: true,
          plannedEnd: true,
          createdAt: true,
          project: { select: { name: true } },
          _count: { select: { samples: true } },
        },
      }),
      this.prisma.workOrder.count({ where }),
    ]);
    return paginate(rows, total, q);
  }

  async workOrder(id: string, ctx: ActionContext) {
    const c = await this.clientOf(ctx);
    const wo = await this.prisma.workOrder.findFirst({
      where: { id, clientId: c.id, status: { notIn: [...WO_HIDDEN] } },
      select: {
        id: true,
        folio: true,
        status: true,
        description: true,
        plannedStart: true,
        plannedEnd: true,
        startedAt: true,
        finishedAt: true,
        project: { select: { name: true, address: true, commune: true } },
        items: {
          orderBy: { position: 'asc' },
          select: { position: true, description: true, unit: true, quantity: true, status: true },
        },
        samples: {
          orderBy: { code: 'asc' },
          select: {
            id: true,
            code: true,
            description: true,
            clientReference: true,
            receivedAt: true,
            status: true,
            testRuns: {
              where: { supersededBy: null, status: { not: 'ANULADO' } },
              orderBy: { code: 'asc' },
              select: {
                code: true,
                status: true,
                methodVersion: { select: { method: { select: { code: true, name: true } } } },
              },
            },
          },
        },
      },
    });
    if (!wo) throw new NotFoundException('Orden de trabajo no encontrada');
    const reports = await this.prisma.testReport.findMany({
      where: { workOrderId: id, status: { in: [...REPORT_VISIBLE] } },
      orderBy: [{ code: 'asc' }, { revision: 'desc' }],
      select: REPORT_SELECT,
    });
    // El avance de cada ensayo se informa sin datos ni resultados: éstos sólo en el informe emitido.
    return {
      ...wo,
      samples: wo.samples.map((s) => ({
        ...s,
        testRuns: s.testRuns.map((t) => ({
          code: t.code,
          method: `${t.methodVersion.method.code} · ${t.methodVersion.method.name}`,
          progress: t.status === 'APROBADO' ? 'TERMINADO' : 'EN_PROCESO',
        })),
      })),
      reports,
    };
  }

  // ───────────── Informes ─────────────

  async reports(q: PortalQueryDto, ctx: ActionContext) {
    const c = await this.clientOf(ctx);
    const where: Prisma.TestReportWhereInput = {
      workOrder: { clientId: c.id },
      status: REPORT_VISIBLE.includes(q.status as never)
        ? (q.status as (typeof REPORT_VISIBLE)[number])
        : { in: [...REPORT_VISIBLE] },
      ...(q.q
        ? {
            OR: [
              { code: { contains: q.q, mode: 'insensitive' } },
              { title: { contains: q.q, mode: 'insensitive' } },
              { workOrder: { folio: { contains: q.q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.testReport.findMany({
        where,
        orderBy: { issuedAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        select: REPORT_SELECT,
      }),
      this.prisma.testReport.count({ where }),
    ]);
    return paginate(rows, total, q);
  }

  /** PDF oficial vigente (el último firmado válidamente o, si no hay firmas, el emitido). */
  async reportPdf(id: string, ctx: ActionContext) {
    const c = await this.clientOf(ctx);
    const r = await this.prisma.testReport.findFirst({
      where: { id, workOrder: { clientId: c.id }, status: { in: [...REPORT_VISIBLE] } },
      select: { id: true, code: true, revision: true, status: true },
    });
    if (!r) throw new NotFoundException('Informe no encontrado');
    const o = await this.signatures.official(id);
    const { buffer } = await this.storage.read(o.fileId);
    await this.audit.record({
      ...auditBase(ctx),
      module: 'informes',
      action: 'descargar_portal',
      entity: 'test_report',
      entityId: id,
      after: { code: r.code, revision: r.revision, sha256: o.sha256, firmas: o.signatures },
    });
    const suffix = r.status === 'ANULADO' ? '-ANULADO' : o.signatures ? '-firmado' : '';
    return { filename: `${r.code}-rev${r.revision}${suffix}.pdf`, buffer };
  }

  // ───────────── Quejas ─────────────

  /** Queja ingresada por el cliente: queda en Calidad para su tratamiento (§7.9). */
  async complaint(dto: PortalComplaintDto, ctx: ActionContext) {
    const c = await this.clientOf(ctx);
    return this.prisma.$transaction(async (tx) => {
      if (dto.reportId) {
        const r = await tx.testReport.findFirst({
          where: { id: dto.reportId, workOrder: { clientId: c.id }, status: { not: 'BORRADOR' } },
        });
        if (!r)
          throw new BusinessError('INFORME_INVALIDO', 'El informe no pertenece a su organización');
      }
      const q = await tx.complaint.create({
        data: {
          code: await nextFolio(tx, 'QJ'),
          clientId: c.id,
          complainantName: ctx.actor.fullName,
          contact: ctx.actor.email,
          channel: 'Portal de clientes',
          receivedAt: chileToday(),
          description: dto.description,
          reportId: dto.reportId ?? null,
          createdById: ctx.actor.id,
        },
        select: { id: true, code: true, status: true, receivedAt: true },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'calidad',
          action: 'registrar_queja',
          entity: 'complaint',
          entityId: q.id,
          after: { code: q.code, canal: 'portal' },
        },
        tx,
      );
      return q;
    });
  }

  async complaints(ctx: ActionContext) {
    const c = await this.clientOf(ctx);
    const rows = await this.prisma.complaint.findMany({
      where: { clientId: c.id },
      orderBy: { receivedAt: 'desc' },
      take: 100,
      select: {
        id: true,
        code: true,
        receivedAt: true,
        description: true,
        status: true,
        response: true,
        acknowledgedAt: true,
        report: { select: { code: true, revision: true } },
      },
    });
    // La respuesta se muestra cuando la queja está cerrada (es la comunicación final).
    return rows.map((r) => ({ ...r, response: r.status === 'CERRADA' ? r.response : null }));
  }
}
