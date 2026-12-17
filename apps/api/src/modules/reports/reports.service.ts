import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import * as QRCode from 'qrcode';
import { APP_ENV, type AppEnv } from '../../config/env';
import { effectiveScope } from '@atylab/permissions';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service';
import { BusinessError, ConcurrencyError } from '../../common/http/errors';
import { orderBy, paginate } from '../../common/http/pagination';
import { auditBase, type ActionContext } from '../../common/http/action-context';
import type { AuthUser } from '../../common/http/request-context';
import { nextFolio } from '../../common/sequences';
import { StorageService } from '../../common/storage/storage.service';
import { AuditService } from '../audit/audit.service';
import { renderReportPdf, type ReportPdfData } from './report-pdf';
import type {
  ReasonDto,
  ReportDto,
  ReportQueryDto,
  UpdateReportDto,
  VersionDto,
} from './reports.dto';

const NONE = { id: { in: [] as string[] } };
export const DEFAULT_STATEMENT =
  'Los resultados se refieren únicamente a las muestras ensayadas, tal como fueron recibidas. ' +
  'Este informe no debe reproducirse parcialmente sin la autorización escrita del laboratorio.';

/** Visibilidad: global, informes de OT de las sucursales del usuario, o preparados por él. */
export function reportScope(actor: AuthUser): Prisma.TestReportWhereInput | null {
  const s = effectiveScope(actor.grants, 'informes:ver');
  if (!s) return null;
  if (s === 'global') return {};
  if (s === 'sucursal')
    return {
      OR: [
        { workOrder: { branchId: { in: actor.branchIds } } },
        { workOrder: { branchId: null } },
        { preparedById: actor.id },
      ],
    };
  return { preparedById: actor.id };
}

/** Código de verificación legible (sin caracteres ambiguos). */
function verificationCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(12);
  let out = '';
  for (let i = 0; i < 12; i++) out += alphabet[bytes[i]! % alphabet.length];
  return `${out.slice(0, 4)}-${out.slice(4, 8)}-${out.slice(8)}`;
}

const person = { select: { id: true, fullName: true } } as const;

const RUN_DETAIL = {
  sample: {
    include: {
      sampleType: { select: { name: true } },
    },
  },
  methodVersion: { include: { method: true } },
  performedBy: person,
  reviewedBy: person,
  results: { orderBy: { key: 'asc' } },
  supersedes: { select: { code: true } },
  equipmentUsed: {
    include: {
      equipment: { select: { code: true, name: true } },
      calibration: { select: { certificateNumber: true } },
    },
  },
} satisfies Prisma.TestRunInclude;

const DETAIL = {
  workOrder: {
    select: {
      id: true,
      folio: true,
      status: true,
      branchId: true,
      client: { select: { id: true, legalName: true, rut: true } },
      project: { select: { id: true, name: true } },
    },
  },
  preparedBy: person,
  issuedBy: person,
  cancelledBy: person,
  supersedes: { select: { id: true, code: true, revision: true, status: true } },
  supersededBy: { select: { id: true, code: true, revision: true, status: true } },
  file: { select: { id: true, size: true, sha256: true } },
  runs: {
    orderBy: { position: 'asc' },
    include: { testRun: { include: RUN_DETAIL } },
  },
} satisfies Prisma.TestReportInclude;

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  /** URL pública de verificación del informe (portal /verificar). */
  verificationUrl(code: string): string | null {
    return this.env.publicBaseUrl ? `${this.env.publicBaseUrl}/verificar/${code}` : null;
  }

  async list(q: ReportQueryDto, ctx: ActionContext) {
    const where: Prisma.TestReportWhereInput = {
      AND: [
        reportScope(ctx.actor) ?? NONE,
        {
          status: q.status,
          workOrderId: q.workOrderId,
          ...(q.q
            ? {
                OR: [
                  { code: { contains: q.q, mode: 'insensitive' } },
                  { title: { contains: q.q, mode: 'insensitive' } },
                  { workOrder: { folio: { contains: q.q, mode: 'insensitive' } } },
                  { workOrder: { client: { legalName: { contains: q.q, mode: 'insensitive' } } } },
                ],
              }
            : {}),
        },
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.testReport.findMany({
        where,
        orderBy: orderBy(q.sort, ['code', 'createdAt', 'issuedAt', 'status'] as const, {
          createdAt: 'desc',
        }),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          workOrder: {
            select: { id: true, folio: true, client: { select: { legalName: true } } },
          },
          preparedBy: person,
          issuedBy: person,
          _count: { select: { runs: true } },
        },
      }),
      this.prisma.testReport.count({ where }),
    ]);
    return paginate(rows, total, q);
  }

  async get(id: string, ctx: ActionContext) {
    const r = await this.prisma.testReport.findFirst({
      where: { AND: [{ id }, reportScope(ctx.actor) ?? NONE] },
      include: DETAIL,
    });
    if (!r) throw new NotFoundException('Informe no encontrado');
    return r;
  }

  /** OT con ensayos aprobados (para iniciar un informe), con su cliente y obra. */
  async workOrders() {
    return this.prisma.workOrder.findMany({
      where: {
        status: { notIn: ['BORRADOR', 'PENDIENTE_APROBACION', 'ANULADA'] },
        samples: { some: { testRuns: { some: { status: 'APROBADO' } } } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: {
        id: true,
        folio: true,
        client: { select: { legalName: true } },
        project: { select: { name: true } },
      },
    });
  }

  /** Ensayos aprobados y vigentes de la OT, con los informes emitidos que ya los incluyen. */
  async candidates(workOrderId: string) {
    const runs = await this.prisma.testRun.findMany({
      where: { sample: { workOrderId }, status: 'APROBADO' },
      orderBy: [{ sample: { code: 'asc' } }, { code: 'asc' }],
      include: {
        sample: { select: { code: true, description: true, clientReference: true } },
        methodVersion: { select: { method: { select: { code: true, name: true } } } },
        supersededBy: { select: { code: true, status: true } },
        reportRuns: {
          where: { report: { status: 'EMITIDO' } },
          select: { report: { select: { code: true, revision: true } } },
        },
      },
    });
    return runs
      .filter((r) => r.supersededBy?.status !== 'APROBADO')
      .map((r) => ({
        id: r.id,
        code: r.code,
        sample: r.sample,
        method: r.methodVersion.method,
        reviewedAt: r.reviewedAt,
        reportedIn: r.reportRuns.map((x) => `${x.report.code} rev. ${x.report.revision}`),
      }));
  }

  /** Verifica que los ensayos sean de la OT, estén aprobados y no tengan una corrección aprobada. */
  private async checkRuns(tx: Tx, workOrderId: string, ids: string[]) {
    const unique = [...new Set(ids)];
    const runs = await tx.testRun.findMany({
      where: { id: { in: unique } },
      select: {
        id: true,
        code: true,
        status: true,
        sample: { select: { workOrderId: true, code: true } },
        supersededBy: { select: { status: true, code: true } },
      },
    });
    if (runs.length !== unique.length)
      throw new BusinessError('ENSAYO_INVALIDO', 'Uno o más ensayos no existen');
    for (const r of runs) {
      if (r.sample.workOrderId !== workOrderId)
        throw new BusinessError(
          'ENSAYO_INVALIDO',
          `El ensayo ${r.code} no pertenece a la orden de trabajo`,
        );
      if (r.status !== 'APROBADO')
        throw new BusinessError('ENSAYO_NO_APROBADO', `El ensayo ${r.code} no está aprobado`);
      if (r.supersededBy?.status === 'APROBADO')
        throw new BusinessError(
          'ENSAYO_CORREGIDO',
          `El ensayo ${r.code} fue corregido por ${r.supersededBy.code}: incluya la corrección`,
        );
    }
    // Orden estable: por muestra y código de ensayo
    return runs
      .sort((a, b) => (a.sample.code + a.code).localeCompare(b.sample.code + b.code))
      .map((r) => r.id);
  }

  private async setRuns(tx: Tx, reportId: string, ids: string[]) {
    await tx.testReportRun.deleteMany({ where: { reportId } });
    await tx.testReportRun.createMany({
      data: ids.map((testRunId, i) => ({ reportId, testRunId, position: i + 1 })),
    });
  }

  async create(dto: ReportDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const wo = await tx.workOrder.findUnique({ where: { id: dto.workOrderId } });
      if (!wo) throw new BusinessError('OT_INVALIDA', 'La orden de trabajo no existe');
      if (['BORRADOR', 'PENDIENTE_APROBACION', 'ANULADA'].includes(wo.status))
        throw new BusinessError(
          'OT_NO_VIGENTE',
          'La orden de trabajo no admite informes en su estado actual',
        );
      const ids = await this.checkRuns(tx, wo.id, dto.testRunIds);
      const r = await tx.testReport.create({
        data: {
          code: await nextFolio(tx, 'INF'),
          workOrderId: wo.id,
          title: dto.title,
          observations: dto.observations ?? null,
          preparedById: ctx.actor.id,
          verificationCode: verificationCode(),
        },
      });
      await this.setRuns(tx, r.id, ids);
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'informes',
          action: 'crear',
          entity: 'test_report',
          entityId: r.id,
          after: { code: r.code, runs: ids.length },
        },
        tx,
      );
      return r;
    });
  }

  private async lock(tx: Tx, id: string, version: number, ctx: ActionContext) {
    const r = await tx.testReport.findFirst({
      where: { AND: [{ id }, reportScope(ctx.actor) ?? NONE] },
    });
    if (!r) throw new NotFoundException('Informe no encontrado');
    if (r.version !== version) throw new ConcurrencyError();
    return r;
  }

  async update(id: string, dto: UpdateReportDto, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, id, dto.version, ctx);
      if (r.status !== 'BORRADOR')
        throw new BusinessError('INFORME_NO_EDITABLE', 'Sólo se edita un informe en borrador');
      if (dto.testRunIds)
        await this.setRuns(tx, id, await this.checkRuns(tx, r.workOrderId, dto.testRunIds));
      await tx.testReport.update({
        where: { id },
        data: {
          title: dto.title,
          observations: dto.observations === undefined ? undefined : dto.observations,
          version: { increment: 1 },
        },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'informes',
          action: 'editar',
          entity: 'test_report',
          entityId: id,
        },
        tx,
      );
    });
    return this.get(id, ctx);
  }

  /** Reúne los datos del informe tal como están registrados, para el PDF. */
  private async pdfData(
    tx: Tx | PrismaService,
    id: string,
    draft: boolean,
  ): Promise<ReportPdfData> {
    const r = await tx.testReport.findUniqueOrThrow({ where: { id }, include: DETAIL });
    const [org, rep] = await Promise.all([
      tx.systemSetting.findUnique({ where: { key: 'organizacion' } }),
      tx.systemSetting.findUnique({ where: { key: 'informes' } }),
    ]);
    const organization = (org?.value as ReportPdfData['organization'] | undefined) ?? {
      legalName: 'Laboratorio',
    };
    const statement =
      (rep?.value as { statement?: string } | undefined)?.statement ?? DEFAULT_STATEMENT;
    const bySample = new Map<string, ReportPdfData['samples'][number]>();
    for (const { testRun: t } of r.runs) {
      const s = bySample.get(t.sampleId) ?? {
        code: t.sample.code,
        description: t.sample.description,
        clientReference: t.sample.clientReference,
        type: t.sample.sampleType.name,
        receivedAt: t.sample.receivedAt,
        samplingDate: t.sample.samplingDate,
        samplingLocation: t.sample.samplingLocation,
        condition: t.sample.condition,
        runs: [],
      };
      s.runs.push({
        code: t.code,
        method: `${t.methodVersion.method.code} · ${t.methodVersion.method.name}`,
        normReference: t.methodVersion.method.normReference,
        methodVersion: t.methodVersion.number,
        recordedAt: t.recordedAt,
        performedBy: t.performedBy?.fullName ?? null,
        reviewedBy: t.reviewedBy?.fullName ?? null,
        reviewedAt: t.reviewedAt,
        conditions: t.conditions,
        observations: t.observations,
        supersedes: t.supersedes?.code ?? null,
        results: t.results
          .filter((x) => x.reported)
          .map((x) => ({
            label: x.label,
            value: x.value.toString(),
            decimals: x.decimals,
            unit: x.unit,
          })),
        equipment: t.equipmentUsed.map((e) => ({
          code: e.equipment.code,
          name: e.equipment.name,
          certificate: e.calibration?.certificateNumber ?? null,
          dueAt: e.calibrationDueAt,
        })),
      });
      bySample.set(t.sampleId, s);
    }
    const verificationUrl = draft ? null : this.verificationUrl(r.verificationCode);
    return {
      draft,
      verificationUrl,
      qrPng: verificationUrl
        ? await QRCode.toBuffer(verificationUrl, {
            margin: 1,
            width: 240,
            errorCorrectionLevel: 'M',
          })
        : null,
      code: r.code,
      revision: r.revision,
      title: r.title,
      observations: r.observations,
      verificationCode: r.verificationCode,
      issuedAt: r.issuedAt,
      issuedBy: r.issuedBy?.fullName ?? null,
      preparedBy: r.preparedBy?.fullName ?? null,
      supersedes: r.supersedes
        ? { code: r.supersedes.code, revision: r.supersedes.revision, reason: r.revisionReason }
        : null,
      organization,
      statement,
      client: { legalName: r.workOrder.client.legalName, rut: r.workOrder.client.rut },
      project: r.workOrder.project?.name ?? null,
      workOrder: r.workOrder.folio,
      samples: [...bySample.values()],
    };
  }

  /** Vista previa del borrador (no se almacena; lleva la marca BORRADOR). */
  async preview(id: string, ctx: ActionContext) {
    const r = await this.get(id, ctx);
    if (r.status !== 'BORRADOR')
      throw new BusinessError('INFORME_EMITIDO', 'Descargue el PDF emitido del informe');
    return {
      filename: `${r.code}-rev${r.revision}-borrador.pdf`,
      buffer: await renderReportPdf(await this.pdfData(this.prisma, id, true)),
    };
  }

  /**
   * Emite el informe: lo autoriza una persona distinta de quien lo preparó, se revalidan los
   * ensayos, se genera el PDF definitivo y se guarda con su SHA-256. Si es una revisión,
   * el informe anterior queda REEMPLAZADO.
   */
  async issue(id: string, dto: VersionDto, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, id, dto.version, ctx);
      if (r.status !== 'BORRADOR')
        throw new BusinessError('INFORME_NO_EDITABLE', 'Sólo se emite un informe en borrador');
      if (r.preparedById === ctx.actor.id)
        throw new ForbiddenException(
          'El informe lo emite una persona distinta de quien lo preparó',
        );
      const runIds = (await tx.testReportRun.findMany({ where: { reportId: id } })).map(
        (x) => x.testRunId,
      );
      if (!runIds.length) throw new BusinessError('INFORME_VACIO', 'El informe no tiene ensayos');
      await this.checkRuns(tx, r.workOrderId, runIds);
      const issuedAt = new Date();
      await tx.testReport.update({
        where: { id },
        data: { issuedById: ctx.actor.id, issuedAt },
      });
      const buffer = await renderReportPdf(await this.pdfData(tx, id, false));
      const file = await this.storage.save(tx, buffer, {
        originalName: `${r.code}-rev${r.revision}.pdf`,
        mimeType: 'application/pdf',
        createdById: ctx.actor.id,
      });
      await tx.testReport.update({
        where: { id },
        data: {
          status: 'EMITIDO',
          fileId: file.id,
          sha256: file.sha256,
          version: { increment: 1 },
        },
      });
      if (r.supersedesId)
        await tx.testReport.update({
          where: { id: r.supersedesId },
          data: { status: 'REEMPLAZADO', version: { increment: 1 } },
        });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'informes',
          action: 'emitir',
          entity: 'test_report',
          entityId: id,
          after: { code: r.code, revision: r.revision, sha256: file.sha256 },
        },
        tx,
      );
    });
    return this.get(id, ctx);
  }

  /** Nueva revisión de un informe emitido (el original se conserva hasta emitir la nueva). */
  async revise(id: string, dto: ReasonDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, id, dto.version, ctx);
      if (r.status !== 'EMITIDO')
        throw new BusinessError('INFORME_NO_EMITIDO', 'Sólo se revisa un informe emitido');
      const pending = await tx.testReport.findUnique({ where: { supersedesId: id } });
      if (pending)
        throw new BusinessError(
          'REVISION_EXISTENTE',
          `Ya existe la revisión ${pending.revision} de este informe (${pending.status.toLowerCase()})`,
        );
      const runs = await tx.testReportRun.findMany({
        where: { reportId: id },
        orderBy: { position: 'asc' },
      });
      const n = await tx.testReport.create({
        data: {
          code: r.code,
          revision: r.revision + 1,
          workOrderId: r.workOrderId,
          title: r.title,
          observations: r.observations,
          preparedById: ctx.actor.id,
          verificationCode: verificationCode(),
          supersedesId: id,
          revisionReason: dto.reason,
        },
      });
      await this.setRuns(
        tx,
        n.id,
        runs.map((x) => x.testRunId),
      );
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'informes',
          action: 'revisar',
          entity: 'test_report',
          entityId: n.id,
          reason: dto.reason,
          after: { code: n.code, revision: n.revision, supersedes: id },
        },
        tx,
      );
      return n;
    });
  }

  async cancel(id: string, dto: ReasonDto, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, id, dto.version, ctx);
      if (!['BORRADOR', 'EMITIDO'].includes(r.status))
        throw new BusinessError('INFORME_NO_ANULABLE', 'El informe ya está anulado o reemplazado');
      await tx.testReport.update({
        where: { id },
        data: {
          status: 'ANULADO',
          cancelReason: dto.reason,
          cancelledById: ctx.actor.id,
          cancelledAt: new Date(),
          version: { increment: 1 },
        },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'informes',
          action: 'anular',
          entity: 'test_report',
          entityId: id,
          reason: dto.reason,
          before: { status: r.status },
        },
        tx,
      );
    });
    return this.get(id, ctx);
  }

  /** Descarga del PDF emitido, verificando su integridad. Queda en la bitácora. */
  async download(id: string, ctx: ActionContext) {
    const r = await this.get(id, ctx);
    if (!r.fileId) throw new BusinessError('INFORME_SIN_PDF', 'El informe aún no se ha emitido');
    const { buffer } = await this.storage.read(r.fileId);
    await this.audit.record({
      ...auditBase(ctx),
      module: 'informes',
      action: 'descargar',
      entity: 'test_report',
      entityId: id,
      after: { code: r.code, revision: r.revision },
    });
    return {
      filename: `${r.code}-rev${r.revision}${r.status === 'ANULADO' ? '-ANULADO' : ''}.pdf`,
      buffer,
    };
  }
}
