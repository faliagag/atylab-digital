import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service';
import { BusinessError, ConcurrencyError } from '../../common/http/errors';
import { orderBy, paginate } from '../../common/http/pagination';
import { auditBase, type ActionContext } from '../../common/http/action-context';
import { nextFolio } from '../../common/sequences';
import { AuditService } from '../audit/audit.service';
import { addDays, chileToday } from '../equipment/fitness';
import { NonconformitiesService, person, toDate } from './nonconformities.service';
import type {
  AuditCloseDto,
  AuditDto,
  AuditQueryDto,
  ComplaintDto,
  ComplaintQueryDto,
  ComplaintTreatDto,
  FindingDto,
  ReasonDto,
  ReviewDto,
  RiskDto,
  RiskQueryDto,
  UpdateAuditDto,
  UpdateReviewDto,
  UpdateRiskDto,
  VersionDto,
} from './quality.dto';

const optDate = (s: string | null | undefined) =>
  s === undefined ? undefined : s === null ? null : toDate(s);

const FINDING_LABEL = {
  NO_CONFORMIDAD: 'No conformidad',
  OBSERVACION: 'Observación',
  OPORTUNIDAD_MEJORA: 'Oportunidad de mejora',
} as const;

@Injectable()
export class QualityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly nc: NonconformitiesService,
  ) {}

  private record(
    tx: Tx,
    ctx: ActionContext,
    module: string,
    action: string,
    entity: string,
    entityId: string,
    extra: { before?: unknown; after?: unknown; reason?: string } = {},
  ) {
    return this.audit.record({ ...auditBase(ctx), module, action, entity, entityId, ...extra }, tx);
  }

  // ───────────── Indicadores ─────────────

  async summary() {
    const today = chileToday();
    const [ncByStatus, ncBySource, caOpen, caOverdue, complaintsOpen, risks, audits, lastReview] =
      await Promise.all([
        this.prisma.nonconformity.groupBy({ by: ['status'], _count: { _all: true } }),
        this.prisma.nonconformity.groupBy({
          by: ['source'],
          where: { status: { in: ['ABIERTA', 'EN_TRATAMIENTO'] } },
          _count: { _all: true },
        }),
        this.prisma.correctiveAction.count({
          where: { status: { in: ['PENDIENTE', 'IMPLEMENTADA'] } },
        }),
        this.prisma.correctiveAction.count({
          where: { status: 'PENDIENTE', dueDate: { lt: today } },
        }),
        this.prisma.complaint.count({ where: { status: { not: 'CERRADA' } } }),
        this.prisma.risk.findMany({
          where: { status: { not: 'CERRADO' }, kind: 'RIESGO' },
          select: {
            id: true,
            code: true,
            title: true,
            category: true,
            likelihood: true,
            impact: true,
            reviewDate: true,
          },
        }),
        this.prisma.internalAudit.findMany({
          where: { status: { in: ['PLANIFICADA', 'EN_EJECUCION'] } },
          orderBy: { plannedDate: 'asc' },
          take: 5,
          select: { id: true, code: true, title: true, plannedDate: true, status: true },
        }),
        this.prisma.managementReview.findFirst({
          where: { status: 'APROBADA' },
          orderBy: { reviewDate: 'desc' },
          select: { id: true, code: true, reviewDate: true },
        }),
      ]);
    const count = (s: string) => ncByStatus.find((x) => x.status === s)?._count._all ?? 0;
    return {
      nonconformities: {
        open: count('ABIERTA') + count('EN_TRATAMIENTO'),
        closed: count('CERRADA'),
        bySource: Object.fromEntries(ncBySource.map((x) => [x.source, x._count._all])),
      },
      correctiveActions: { open: caOpen, overdue: caOverdue },
      complaints: { open: complaintsOpen },
      risks: {
        open: risks.length,
        reviewOverdue: risks.filter((r) => r.reviewDate && r.reviewDate < today).length,
        top: risks
          .map((r) => ({ ...r, score: r.likelihood * r.impact }))
          .sort((a, b) => b.score - a.score)
          .slice(0, 5),
      },
      audits: { upcoming: audits },
      lastReview,
      generatedAt: new Date().toISOString(),
    };
  }

  // ───────────── Quejas ─────────────

  async listComplaints(q: ComplaintQueryDto) {
    const where: Prisma.ComplaintWhereInput = {
      status: q.status as Prisma.ComplaintWhereInput['status'],
      ...(q.q
        ? {
            OR: [
              { code: { contains: q.q, mode: 'insensitive' } },
              { complainantName: { contains: q.q, mode: 'insensitive' } },
              { client: { legalName: { contains: q.q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.complaint.findMany({
        where,
        orderBy: orderBy(q.sort, ['code', 'receivedAt', 'status'] as const, { receivedAt: 'desc' }),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: { client: { select: { id: true, legalName: true } }, handler: person },
      }),
      this.prisma.complaint.count({ where }),
    ]);
    return paginate(rows, total, q);
  }

  async getComplaint(id: string) {
    const c = await this.prisma.complaint.findUnique({
      where: { id },
      include: {
        client: { select: { id: true, legalName: true } },
        report: { select: { id: true, code: true, revision: true } },
        handler: person,
        closedBy: person,
        createdBy: person,
        nonconformity: { select: { id: true, code: true, status: true } },
      },
    });
    if (!c) throw new NotFoundException('Queja no encontrada');
    return c;
  }

  async createComplaint(dto: ComplaintDto, ctx: ActionContext) {
    const receivedAt = toDate(dto.receivedAt);
    if (receivedAt > chileToday())
      throw new BusinessError('FECHA_FUTURA', 'La fecha de recepción no puede ser futura');
    return this.prisma.$transaction(async (tx) => {
      const c = await tx.complaint.create({
        data: {
          code: await nextFolio(tx, 'QJ'),
          clientId: dto.clientId ?? null,
          complainantName: dto.complainantName,
          contact: dto.contact ?? null,
          channel: dto.channel,
          receivedAt,
          description: dto.description,
          reportId: dto.reportId ?? null,
          handlerId: dto.handlerId ?? null,
          createdById: ctx.actor.id,
        },
      });
      await this.record(tx, ctx, 'calidad', 'registrar_queja', 'complaint', c.id, {
        after: { code: c.code, complainant: c.complainantName },
      });
      return c;
    });
  }

  private async lockComplaint(tx: Tx, id: string, version: number) {
    const c = await tx.complaint.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Queja no encontrada');
    if (c.version !== version) throw new ConcurrencyError();
    if (c.status === 'CERRADA') throw new BusinessError('QUEJA_CERRADA', 'La queja está cerrada');
    return c;
  }

  async treatComplaint(id: string, dto: ComplaintTreatDto, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      const c = await this.lockComplaint(tx, id, dto.version);
      const data = {
        handlerId: dto.handlerId,
        acknowledgedAt: optDate(dto.acknowledgedAt),
        investigation: dto.investigation,
        outcome: dto.outcome,
        response: dto.response,
      };
      await tx.complaint.update({
        where: { id },
        data: { ...data, status: 'EN_TRATAMIENTO', version: { increment: 1 } },
      });
      await this.record(tx, ctx, 'calidad', 'tratar_queja', 'complaint', id, {
        before: { status: c.status, outcome: c.outcome },
        after: { ...dto, version: undefined },
      });
    });
    return this.getComplaint(id);
  }

  /** Abre una no conformidad a partir de una queja procedente. */
  async complaintNc(id: string, dto: VersionDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const c = await this.lockComplaint(tx, id, dto.version);
      if (c.nonconformityId)
        throw new BusinessError('NC_EXISTENTE', 'La queja ya tiene una no conformidad');
      const nc = await this.nc.createIn(
        tx,
        {
          source: 'QUEJA',
          title: `Queja ${c.code}: ${c.complainantName}`.slice(0, 200),
          description: c.description,
          detectedAt: c.receivedAt.toISOString().slice(0, 10),
          reportIds: c.reportId ? [c.reportId] : [],
        },
        ctx,
      );
      await tx.complaint.update({
        where: { id },
        data: { nonconformityId: nc.id, status: 'EN_TRATAMIENTO', version: { increment: 1 } },
      });
      return nc;
    });
  }

  /** Cierre: acuse de recibo, decisión y respuesta; lo decide otra persona que quien la trató. */
  async closeComplaint(id: string, dto: VersionDto, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      const c = await this.lockComplaint(tx, id, dto.version);
      if (c.handlerId === ctx.actor.id)
        throw new ForbiddenException('La queja la cierra una persona distinta de quien la trató');
      if (!c.acknowledgedAt || !c.outcome || !c.response)
        throw new BusinessError(
          'QUEJA_INCOMPLETA',
          'Para cerrar registre el acuse de recibo, la decisión (procedente o no) y la respuesta',
        );
      await tx.complaint.update({
        where: { id },
        data: {
          status: 'CERRADA',
          closedById: ctx.actor.id,
          closedAt: new Date(),
          version: { increment: 1 },
        },
      });
      await this.record(tx, ctx, 'calidad', 'cerrar_queja', 'complaint', id, {
        after: { code: c.code, outcome: c.outcome },
      });
    });
    return this.getComplaint(id);
  }

  // ───────────── Riesgos y oportunidades ─────────────

  async listRisks(q: RiskQueryDto) {
    const where: Prisma.RiskWhereInput = {
      status: q.status as Prisma.RiskWhereInput['status'],
      category: q.category as Prisma.RiskWhereInput['category'],
      kind: q.kind as Prisma.RiskWhereInput['kind'],
    };
    const today = chileToday();
    const rows = await this.prisma.risk.findMany({
      where,
      orderBy: { code: 'asc' },
      include: { owner: person },
      take: 500,
    });
    return rows
      .map((r) => ({
        ...r,
        score: r.likelihood * r.impact,
        residualScore:
          r.residualLikelihood && r.residualImpact ? r.residualLikelihood * r.residualImpact : null,
        reviewOverdue: !!r.reviewDate && r.reviewDate < today && r.status !== 'CERRADO',
      }))
      .sort((a, b) => b.score - a.score);
  }

  async createRisk(dto: RiskDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const r = await tx.risk.create({
        data: {
          code: await nextFolio(tx, 'RG'),
          kind: dto.kind,
          category: dto.category,
          title: dto.title,
          description: dto.description,
          likelihood: dto.likelihood,
          impact: dto.impact,
          treatment: dto.treatment ?? null,
          residualLikelihood: dto.residualLikelihood ?? null,
          residualImpact: dto.residualImpact ?? null,
          ownerId: dto.ownerId ?? null,
          reviewDate: optDate(dto.reviewDate) ?? null,
          status: dto.status ?? 'ABIERTO',
          createdById: ctx.actor.id,
        },
      });
      await this.record(tx, ctx, 'riesgos', 'crear', 'risk', r.id, {
        after: { code: r.code, title: r.title, likelihood: r.likelihood, impact: r.impact },
      });
      return r;
    });
  }

  async updateRisk(id: string, dto: UpdateRiskDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const r = await tx.risk.findUnique({ where: { id } });
      if (!r) throw new NotFoundException('Riesgo no encontrado');
      if (r.version !== dto.version) throw new ConcurrencyError();
      const { version: _v, reviewDate, ...rest } = dto;
      const n = await tx.risk.update({
        where: { id },
        data: { ...rest, reviewDate: optDate(reviewDate), version: { increment: 1 } },
      });
      await this.record(tx, ctx, 'riesgos', 'editar', 'risk', id, {
        before: {
          likelihood: r.likelihood,
          impact: r.impact,
          status: r.status,
          treatment: r.treatment,
        },
        after: {
          likelihood: n.likelihood,
          impact: n.impact,
          status: n.status,
          treatment: n.treatment,
        },
      });
      return n;
    });
  }

  // ───────────── Auditorías internas ─────────────

  async listAudits(q: AuditQueryDto) {
    const where: Prisma.InternalAuditWhereInput = {
      status: q.status as Prisma.InternalAuditWhereInput['status'],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.internalAudit.findMany({
        where,
        orderBy: orderBy(q.sort, ['code', 'plannedDate', 'status'] as const, {
          plannedDate: 'desc',
        }),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          leadAuditor: person,
          auditee: person,
          _count: { select: { findings: true } },
        },
      }),
      this.prisma.internalAudit.count({ where }),
    ]);
    return paginate(rows, total, q);
  }

  async getAudit(id: string) {
    const a = await this.prisma.internalAudit.findUnique({
      where: { id },
      include: {
        leadAuditor: person,
        auditee: person,
        closedBy: person,
        createdBy: person,
        findings: {
          orderBy: { number: 'asc' },
          include: {
            createdBy: person,
            nonconformity: { select: { id: true, code: true, status: true } },
          },
        },
      },
    });
    if (!a) throw new NotFoundException('Auditoría no encontrada');
    return a;
  }

  private independence(lead: string | undefined, auditee: string | null | undefined) {
    if (lead && auditee && lead === auditee)
      throw new BusinessError(
        'AUDITOR_NO_INDEPENDIENTE',
        'El auditor líder no puede auditar el área de la que es responsable',
      );
  }

  async createAudit(dto: AuditDto, ctx: ActionContext) {
    this.independence(dto.leadAuditorId, dto.auditeeId);
    return this.prisma.$transaction(async (tx) => {
      const a = await tx.internalAudit.create({
        data: {
          code: await nextFolio(tx, 'AUD'),
          title: dto.title,
          scope: dto.scope,
          criteria: dto.criteria,
          area: dto.area ?? null,
          plannedDate: toDate(dto.plannedDate),
          leadAuditorId: dto.leadAuditorId,
          auditeeId: dto.auditeeId ?? null,
          team: dto.team ?? null,
          createdById: ctx.actor.id,
        },
      });
      await this.record(tx, ctx, 'auditorias', 'planificar', 'internal_audit', a.id, {
        after: { code: a.code, title: a.title, plannedDate: dto.plannedDate },
      });
      return a;
    });
  }

  private async lockAudit(tx: Tx, id: string, version: number) {
    const a = await tx.internalAudit.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('Auditoría no encontrada');
    if (a.version !== version) throw new ConcurrencyError();
    if (['CERRADA', 'ANULADA'].includes(a.status))
      throw new BusinessError('AUDITORIA_CERRADA', 'La auditoría está cerrada o anulada');
    return a;
  }

  async updateAudit(id: string, dto: UpdateAuditDto, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      const a = await this.lockAudit(tx, id, dto.version);
      if (a.status !== 'PLANIFICADA')
        throw new BusinessError('AUDITORIA_INICIADA', 'Sólo se edita una auditoría planificada');
      this.independence(
        dto.leadAuditorId ?? a.leadAuditorId,
        dto.auditeeId === undefined ? a.auditeeId : dto.auditeeId,
      );
      const { version: _v, plannedDate, ...rest } = dto;
      await tx.internalAudit.update({
        where: { id },
        data: {
          ...rest,
          plannedDate: plannedDate ? toDate(plannedDate) : undefined,
          version: { increment: 1 },
        },
      });
      await this.record(tx, ctx, 'auditorias', 'editar', 'internal_audit', id, {
        after: { ...dto, version: undefined },
      });
    });
    return this.getAudit(id);
  }

  async startAudit(id: string, dto: VersionDto, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      const a = await this.lockAudit(tx, id, dto.version);
      if (a.status !== 'PLANIFICADA')
        throw new BusinessError('AUDITORIA_INICIADA', 'La auditoría ya está en ejecución');
      await tx.internalAudit.update({
        where: { id },
        data: { status: 'EN_EJECUCION', startedAt: new Date(), version: { increment: 1 } },
      });
      await this.record(tx, ctx, 'auditorias', 'iniciar', 'internal_audit', id);
    });
    return this.getAudit(id);
  }

  /** Registra un hallazgo; una no conformidad abre automáticamente su NC. */
  async addFinding(id: string, dto: FindingDto, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      const a = await tx.internalAudit.findUnique({ where: { id } });
      if (!a) throw new NotFoundException('Auditoría no encontrada');
      if (a.status !== 'EN_EJECUCION')
        throw new BusinessError(
          'AUDITORIA_NO_EN_EJECUCION',
          'Sólo se registran hallazgos durante la ejecución de la auditoría',
        );
      const last = await tx.auditFinding.findFirst({
        where: { auditId: id },
        orderBy: { number: 'desc' },
      });
      const number = (last?.number ?? 0) + 1;
      let nonconformityId: string | null = null;
      if (dto.type === 'NO_CONFORMIDAD') {
        const nc = await this.nc.createIn(
          tx,
          {
            source: 'AUDITORIA_INTERNA',
            title: `Auditoría ${a.code}, hallazgo ${number}${dto.clause ? ` (§${dto.clause})` : ''}`,
            description: dto.description,
            area: a.area,
            detectedAt: chileToday().toISOString().slice(0, 10),
          },
          ctx,
        );
        nonconformityId = nc.id;
      }
      const f = await tx.auditFinding.create({
        data: {
          auditId: id,
          number,
          type: dto.type,
          clause: dto.clause ?? null,
          description: dto.description,
          evidence: dto.evidence ?? null,
          nonconformityId,
          createdById: ctx.actor.id,
        },
      });
      await tx.internalAudit.update({ where: { id }, data: { version: { increment: 1 } } });
      await this.record(tx, ctx, 'auditorias', 'hallazgo', 'internal_audit', id, {
        after: { number, type: FINDING_LABEL[dto.type], clause: dto.clause, findingId: f.id },
      });
    });
    return this.getAudit(id);
  }

  async closeAudit(id: string, dto: AuditCloseDto, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      const a = await this.lockAudit(tx, id, dto.version);
      if (a.status !== 'EN_EJECUCION')
        throw new BusinessError('AUDITORIA_NO_EN_EJECUCION', 'La auditoría no está en ejecución');
      await tx.internalAudit.update({
        where: { id },
        data: {
          status: 'CERRADA',
          conclusions: dto.conclusions,
          closedById: ctx.actor.id,
          closedAt: new Date(),
          version: { increment: 1 },
        },
      });
      await this.record(tx, ctx, 'auditorias', 'cerrar', 'internal_audit', id, {
        after: { code: a.code },
      });
    });
    return this.getAudit(id);
  }

  async cancelAudit(id: string, dto: ReasonDto, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      const a = await this.lockAudit(tx, id, dto.version);
      if (await tx.auditFinding.count({ where: { auditId: id } }))
        throw new BusinessError(
          'AUDITORIA_CON_HALLAZGOS',
          'La auditoría tiene hallazgos registrados: ciérrela con sus conclusiones',
        );
      await tx.internalAudit.update({
        where: { id },
        data: { status: 'ANULADA', cancelReason: dto.reason, version: { increment: 1 } },
      });
      await this.record(tx, ctx, 'auditorias', 'anular', 'internal_audit', id, {
        reason: dto.reason,
        before: { status: a.status },
      });
    });
    return this.getAudit(id);
  }

  // ───────────── Revisión por la dirección ─────────────

  listReviews() {
    return this.prisma.managementReview.findMany({
      orderBy: { reviewDate: 'desc' },
      take: 100,
      include: { createdBy: person, approvedBy: person },
    });
  }

  async getReview(id: string) {
    const r = await this.prisma.managementReview.findUnique({
      where: { id },
      include: { createdBy: person, approvedBy: person },
    });
    if (!r) throw new NotFoundException('Revisión no encontrada');
    return r;
  }

  async createReview(dto: ReviewDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const r = await tx.managementReview.create({
        data: {
          code: await nextFolio(tx, 'RD'),
          reviewDate: toDate(dto.reviewDate),
          participants: dto.participants,
          inputs: dto.inputs,
          outputs: dto.outputs,
          createdById: ctx.actor.id,
        },
      });
      await this.record(tx, ctx, 'calidad', 'crear_revision', 'management_review', r.id, {
        after: { code: r.code },
      });
      return r;
    });
  }

  async updateReview(id: string, dto: UpdateReviewDto, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.managementReview.findUnique({ where: { id } });
      if (!r) throw new NotFoundException('Revisión no encontrada');
      if (r.version !== dto.version) throw new ConcurrencyError();
      if (r.status !== 'BORRADOR')
        throw new BusinessError('REVISION_APROBADA', 'La revisión aprobada no se modifica');
      const { version: _v, reviewDate, ...rest } = dto;
      await tx.managementReview.update({
        where: { id },
        data: {
          ...rest,
          reviewDate: reviewDate ? toDate(reviewDate) : undefined,
          version: { increment: 1 },
        },
      });
      await this.record(tx, ctx, 'calidad', 'editar_revision', 'management_review', id);
    });
    return this.getReview(id);
  }

  /** Aprobación por otra persona: congela la revisión con los indicadores del momento. */
  async approveReview(id: string, dto: VersionDto, ctx: ActionContext) {
    const indicators = await this.summary();
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.managementReview.findUnique({ where: { id } });
      if (!r) throw new NotFoundException('Revisión no encontrada');
      if (r.version !== dto.version) throw new ConcurrencyError();
      if (r.status !== 'BORRADOR')
        throw new BusinessError('REVISION_APROBADA', 'La revisión ya está aprobada');
      if (r.createdById === ctx.actor.id)
        throw new ForbiddenException(
          'La revisión la aprueba una persona distinta de quien la redactó',
        );
      await tx.managementReview.update({
        where: { id },
        data: {
          status: 'APROBADA',
          approvedById: ctx.actor.id,
          approvedAt: new Date(),
          indicators: indicators as unknown as Prisma.InputJsonValue,
          version: { increment: 1 },
        },
      });
      await this.record(tx, ctx, 'calidad', 'aprobar_revision', 'management_review', id, {
        after: { code: r.code },
      });
    });
    return this.getReview(id);
  }

  /** Próximos vencimientos de calidad (para el panel): acciones en los próximos 15 días. */
  upcomingActions() {
    const today = chileToday();
    return this.prisma.correctiveAction.findMany({
      where: { status: 'PENDIENTE', dueDate: { lte: addDays(today, 15) } },
      orderBy: { dueDate: 'asc' },
      take: 20,
      include: {
        responsible: person,
        nonconformity: { select: { id: true, code: true } },
      },
    });
  }
}
