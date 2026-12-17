import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { X509Certificate } from 'node:crypto';
import { hasPermission } from '@atylab/permissions';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service';
import { BusinessError, ConcurrencyError } from '../../common/http/errors';
import { auditBase, type ActionContext } from '../../common/http/action-context';
import { detectFileType, sha256, StorageService } from '../../common/storage/storage.service';
import { AuditService } from '../audit/audit.service';
import { reportScope } from '../reports/reports.service';
import {
  buildChain,
  fingerprint,
  validatePdfSignature,
  type ValidationReport,
} from './pades-validator';
import type {
  ReasonReviewDto,
  ReviewDto,
  TrustAnchorUploadDto,
  UpdateTrustAnchorDto,
} from './signatures.dto';

const NONE = { id: { in: [] as string[] } };
const person = { select: { id: true, fullName: true } } as const;
const MAX_CRL_BYTES = 10 * 1024 * 1024;
const CRL_CACHE_MS = 10 * 60 * 1000;

const SIGNATURE = {
  signer: person,
  file: { select: { id: true, size: true, sha256: true } },
  signerCertificate: { select: { id: true, subject: true, issuer: true, serialNumber: true } },
} satisfies Prisma.ReportSignatureInclude;

const cn = (subject: string) =>
  /(?:^|[\n,]\s*)CN=([^\n,]+)/.exec(subject)?.[1]?.trim() ?? subject.slice(0, 120);

/** Lee un certificado público X.509 (PEM o DER). Rechaza archivos con claves privadas. */
export function readPublicCertificate(buf: Buffer | undefined): X509Certificate {
  if (!buf?.length)
    throw new BusinessError('ARCHIVO_REQUERIDO', 'Adjunte el certificado (.cer, .crt o .pem)');
  if (buf.length > 64 * 1024)
    throw new BusinessError(
      'CERTIFICADO_INVALIDO',
      'El archivo es demasiado grande para un certificado',
    );
  const text = buf.toString('latin1');
  if (/PRIVATE KEY/.test(text))
    throw new BusinessError(
      'CLAVE_PRIVADA',
      'El archivo contiene una clave privada. Nunca la entregue: suba sólo el certificado público.',
    );
  try {
    return new X509Certificate(buf);
  } catch {
    throw new BusinessError(
      'CERTIFICADO_INVALIDO',
      'No es un certificado X.509 válido (se aceptan .cer, .crt o .pem con el certificado público; no .pfx/.p12)',
    );
  }
}

@Injectable()
export class SignaturesService {
  private readonly log = new Logger(SignaturesService.name);
  private readonly crlCache = new Map<string, { at: number; data: Buffer | null }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  /** Descarga una CRL (sólo http/https, con tiempo y tamaño máximos). */
  fetchCrl = async (url: string): Promise<Buffer | null> => {
    const hit = this.crlCache.get(url);
    if (hit && Date.now() - hit.at < CRL_CACHE_MS && hit.data) return hit.data;
    let data: Buffer | null = null;
    try {
      const u = new URL(url);
      if (!['http:', 'https:'].includes(u.protocol)) return null;
      const res = await fetch(u, { signal: AbortSignal.timeout(10_000), redirect: 'follow' });
      if (res.ok) {
        const len = Number(res.headers.get('content-length') ?? 0);
        if (len <= MAX_CRL_BYTES) {
          const b = Buffer.from(await res.arrayBuffer());
          if (b.length <= MAX_CRL_BYTES) data = b;
        }
      }
    } catch (e) {
      this.log.warn(`No se pudo obtener la CRL ${url}: ${(e as Error).message}`);
    }
    this.crlCache.set(url, { at: Date.now(), data });
    return data;
  };

  private async anchors(tx: Tx | PrismaService = this.prisma) {
    return (await tx.signatureTrustAnchor.findMany({ where: { active: true } })).map(
      (a) => a.certificatePem,
    );
  }

  // ───────────── Autoridades de confianza ─────────────

  listAnchors() {
    return this.prisma.signatureTrustAnchor.findMany({
      orderBy: [{ active: 'desc' }, { name: 'asc' }],
      select: {
        id: true,
        name: true,
        fingerprint: true,
        subject: true,
        validFrom: true,
        validTo: true,
        active: true,
        version: true,
        createdAt: true,
        createdBy: person,
      },
    });
  }

  async addAnchor(file: Buffer | undefined, dto: TrustAnchorUploadDto, ctx: ActionContext) {
    const cert = readPublicCertificate(file);
    if (!cert.ca)
      throw new BusinessError(
        'NO_ES_AUTORIDAD',
        'El certificado no es de una autoridad certificadora (CA): suba la raíz o intermedia del PSC',
      );
    const fp = fingerprint(cert.raw);
    if (await this.prisma.signatureTrustAnchor.findUnique({ where: { fingerprint: fp } }))
      throw new BusinessError('AUTORIDAD_DUPLICADA', 'Esa autoridad ya está registrada');
    return this.prisma.$transaction(async (tx) => {
      const a = await tx.signatureTrustAnchor.create({
        data: {
          name: dto.name,
          certificatePem: cert.toString(),
          fingerprint: fp,
          subject: cert.subject.replace(/\n/g, ', ').slice(0, 1000),
          validFrom: new Date(cert.validFrom),
          validTo: new Date(cert.validTo),
          createdById: ctx.actor.id,
        },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'firma',
          action: 'agregar_autoridad',
          entity: 'signature_trust_anchor',
          entityId: a.id,
          after: { name: a.name, fingerprint: fp, subject: a.subject },
        },
        tx,
      );
      return { id: a.id };
    });
  }

  async updateAnchor(id: string, dto: UpdateTrustAnchorDto, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      const a = await tx.signatureTrustAnchor.findUnique({ where: { id } });
      if (!a) throw new NotFoundException('Autoridad no encontrada');
      if (a.version !== dto.version) throw new ConcurrencyError();
      await tx.signatureTrustAnchor.update({
        where: { id },
        data: { name: dto.name, active: dto.active, version: { increment: 1 } },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'firma',
          action: 'editar_autoridad',
          entity: 'signature_trust_anchor',
          entityId: id,
          before: { name: a.name, active: a.active },
          after: { name: dto.name ?? a.name, active: dto.active ?? a.active },
        },
        tx,
      );
    });
    return { ok: true };
  }

  // ───────────── Certificados de firmantes ─────────────

  listCertificates(ctx: ActionContext, status?: string) {
    const all = hasPermission(ctx.actor.grants, 'firma:administrar', 'global');
    return this.prisma.signerCertificate.findMany({
      where: {
        userId: all ? undefined : ctx.actor.id,
        status: status as Prisma.SignerCertificateWhereInput['status'],
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        subject: true,
        issuer: true,
        serialNumber: true,
        fingerprint: true,
        validFrom: true,
        validTo: true,
        status: true,
        reason: true,
        reviewedAt: true,
        version: true,
        createdAt: true,
        user: person,
        reviewedBy: person,
      },
    });
  }

  async registerCertificate(file: Buffer | undefined, ctx: ActionContext) {
    const cert = readPublicCertificate(file);
    if (cert.ca)
      throw new BusinessError(
        'CERTIFICADO_INVALIDO',
        'Es un certificado de autoridad, no el certificado personal de firma',
      );
    if (new Date(cert.validTo).getTime() < Date.now())
      throw new BusinessError('CERTIFICADO_VENCIDO', 'El certificado está vencido');
    const fp = fingerprint(cert.raw);
    if (await this.prisma.signerCertificate.findUnique({ where: { fingerprint: fp } }))
      throw new BusinessError('CERTIFICADO_DUPLICADO', 'Ese certificado ya está registrado');
    return this.prisma.$transaction(async (tx) => {
      const c = await tx.signerCertificate.create({
        data: {
          userId: ctx.actor.id,
          certificatePem: cert.toString(),
          fingerprint: fp,
          subject: cert.subject.replace(/\n/g, ', ').slice(0, 1000),
          issuer: cert.issuer.replace(/\n/g, ', ').slice(0, 1000),
          serialNumber: cert.serialNumber.slice(0, 100),
          validFrom: new Date(cert.validFrom),
          validTo: new Date(cert.validTo),
        },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'firma',
          action: 'registrar_certificado',
          entity: 'signer_certificate',
          entityId: c.id,
          after: { subject: c.subject, fingerprint: fp },
        },
        tx,
      );
      return { id: c.id, status: c.status };
    });
  }

  private async lockCert(tx: Tx, id: string, version: number) {
    const c = await tx.signerCertificate.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Certificado no encontrado');
    if (c.version !== version) throw new ConcurrencyError();
    return c;
  }

  /** Aprueba el certificado de otra persona: debe emanar de una autoridad de confianza activa. */
  async approveCertificate(id: string, dto: ReviewDto, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      const c = await this.lockCert(tx, id, dto.version);
      if (c.userId === ctx.actor.id)
        throw new ForbiddenException(
          'El certificado lo aprueba una persona distinta de su titular',
        );
      if (c.status !== 'PENDIENTE')
        throw new BusinessError('CERTIFICADO_REVISADO', 'El certificado ya fue revisado');
      const anchors = (await this.anchors(tx)).map((p) => new X509Certificate(p));
      if (!anchors.length)
        throw new BusinessError(
          'SIN_AUTORIDADES',
          'Registre primero la autoridad (CA) del PSC que emitió el certificado',
        );
      const cert = new X509Certificate(c.certificatePem);
      if (!buildChain(cert, anchors, anchors).trusted)
        throw new BusinessError(
          'CADENA_NO_CONFIABLE',
          'El certificado no fue emitido por una autoridad de confianza registrada',
        );
      if (new Date(cert.validTo).getTime() < Date.now())
        throw new BusinessError('CERTIFICADO_VENCIDO', 'El certificado está vencido');
      await tx.signerCertificate.update({
        where: { id },
        data: {
          status: 'APROBADO',
          reviewedById: ctx.actor.id,
          reviewedAt: new Date(),
          reason: dto.reason ?? null,
          version: { increment: 1 },
        },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'firma',
          action: 'aprobar_certificado',
          entity: 'signer_certificate',
          entityId: id,
          after: { userId: c.userId, fingerprint: c.fingerprint },
        },
        tx,
      );
    });
    return { ok: true };
  }

  async rejectCertificate(id: string, dto: ReasonReviewDto, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      const c = await this.lockCert(tx, id, dto.version);
      if (c.userId === ctx.actor.id)
        throw new ForbiddenException('El certificado lo revisa una persona distinta de su titular');
      if (c.status !== 'PENDIENTE')
        throw new BusinessError('CERTIFICADO_REVISADO', 'El certificado ya fue revisado');
      await tx.signerCertificate.update({
        where: { id },
        data: {
          status: 'RECHAZADO',
          reviewedById: ctx.actor.id,
          reviewedAt: new Date(),
          reason: dto.reason,
          version: { increment: 1 },
        },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'firma',
          action: 'rechazar_certificado',
          entity: 'signer_certificate',
          entityId: id,
          reason: dto.reason,
        },
        tx,
      );
    });
    return { ok: true };
  }

  /** Revoca un certificado aprobado (su titular o un administrador de firma). Es definitivo. */
  async revokeCertificate(id: string, dto: ReasonReviewDto, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      const c = await this.lockCert(tx, id, dto.version);
      const admin = hasPermission(ctx.actor.grants, 'firma:administrar', 'global');
      if (c.userId !== ctx.actor.id && !admin)
        throw new ForbiddenException('Sólo su titular o un administrador de firma lo revoca');
      if (c.status !== 'APROBADO')
        throw new BusinessError(
          'CERTIFICADO_NO_APROBADO',
          'Sólo se revoca un certificado aprobado',
        );
      await tx.signerCertificate.update({
        where: { id },
        data: { status: 'REVOCADO', reason: dto.reason, version: { increment: 1 } },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'firma',
          action: 'revocar_certificado',
          entity: 'signer_certificate',
          entityId: id,
          reason: dto.reason,
        },
        tx,
      );
    });
    return { ok: true };
  }

  // ───────────── Firma de informes ─────────────

  /** Documento oficial vigente: el último PDF con firma válida o, si no hay, el PDF emitido. */
  async official(reportId: string, tx: Tx | PrismaService = this.prisma) {
    const r = await tx.testReport.findUniqueOrThrow({
      where: { id: reportId },
      select: { fileId: true, sha256: true },
    });
    const last = await tx.reportSignature.findFirst({
      where: { reportId, result: 'VALIDA' },
      orderBy: { sequence: 'desc' },
      select: { fileId: true, sha256: true, sequence: true },
    });
    if (last) return { fileId: last.fileId, sha256: last.sha256, signatures: last.sequence };
    if (!r.fileId || !r.sha256)
      throw new BusinessError('INFORME_SIN_PDF', 'El informe aún no se ha emitido');
    return { fileId: r.fileId, sha256: r.sha256, signatures: 0 };
  }

  private async scopedReport(id: string, ctx: ActionContext) {
    const r = await this.prisma.testReport.findFirst({
      where: { AND: [{ id }, reportScope(ctx.actor) ?? NONE] },
      select: {
        id: true,
        code: true,
        revision: true,
        title: true,
        status: true,
        issuedAt: true,
        sha256: true,
        workOrder: { select: { folio: true, client: { select: { legalName: true } } } },
      },
    });
    if (!r) throw new NotFoundException('Informe no encontrado');
    return r;
  }

  /** Informes emitidos (para firmar), con sus firmas. */
  async reports(ctx: ActionContext) {
    const rows = await this.prisma.testReport.findMany({
      where: { AND: [{ status: 'EMITIDO' }, reportScope(ctx.actor) ?? NONE] },
      orderBy: { issuedAt: 'desc' },
      take: 200,
      select: {
        id: true,
        code: true,
        revision: true,
        title: true,
        issuedAt: true,
        workOrder: { select: { folio: true, client: { select: { legalName: true } } } },
        signatures: {
          orderBy: { sequence: 'asc' },
          select: { sequence: true, result: true, signerId: true, signer: person },
        },
      },
    });
    return rows.map((r) => ({
      ...r,
      signedByMe: r.signatures.some((s) => s.signerId === ctx.actor.id && s.result === 'VALIDA'),
      pending: r.signatures.some((s) => s.result === 'NO_CONCLUYENTE'),
    }));
  }

  async reportSignatures(id: string, ctx: ActionContext) {
    const r = await this.scopedReport(id, ctx);
    const signatures = await this.prisma.reportSignature.findMany({
      where: { reportId: id },
      orderBy: { sequence: 'asc' },
      include: SIGNATURE,
    });
    const myCerts = await this.prisma.signerCertificate.count({
      where: { userId: ctx.actor.id, status: 'APROBADO', validTo: { gt: new Date() } },
    });
    const official = r.status === 'BORRADOR' ? null : await this.official(id);
    return {
      report: r,
      official: official && { sha256: official.sha256, signatures: official.signatures },
      signatures,
      me: {
        canSign: hasPermission(ctx.actor.grants, 'firma:firmar', 'propio'),
        approvedCertificates: myCerts,
        signed: signatures.some((s) => s.signerId === ctx.actor.id && s.result === 'VALIDA'),
      },
    };
  }

  /** PDF que se debe firmar (el oficial vigente). La descarga queda en la bitácora. */
  async document(id: string, ctx: ActionContext) {
    const r = await this.scopedReport(id, ctx);
    if (r.status === 'BORRADOR')
      throw new BusinessError('INFORME_SIN_PDF', 'El informe aún no se ha emitido');
    const o = await this.official(id);
    const { buffer } = await this.storage.read(o.fileId);
    await this.audit.record({
      ...auditBase(ctx),
      module: 'informes',
      action: 'descargar',
      entity: 'test_report',
      entityId: id,
      after: { code: r.code, revision: r.revision, firmas: o.signatures, sha256: o.sha256 },
    });
    const suffix = o.signatures ? `-firmado${o.signatures > 1 ? `-${o.signatures}` : ''}` : '';
    return { filename: `${r.code}-rev${r.revision}${suffix}.pdf`, buffer };
  }

  private async validate(
    pdf: Buffer,
    base: Buffer,
    signerId: string,
    tx: Tx | PrismaService = this.prisma,
  ): Promise<{ report: ValidationReport; certId: string | null }> {
    const certs = await tx.signerCertificate.findMany({
      where: { userId: signerId, status: 'APROBADO' },
      select: { id: true, fingerprint: true },
    });
    const report = await validatePdfSignature(pdf, {
      trustAnchors: await this.anchors(tx),
      basePdf: base,
      signerFingerprints: certs.map((c) => c.fingerprint),
      fetchCrl: this.fetchCrl,
    });
    const fp = report.signer?.fingerprint256;
    return { report, certId: certs.find((c) => c.fingerprint === fp)?.id ?? null };
  }

  /**
   * Recibe el PDF firmado por su titular y valida la firma. Si es INVÁLIDA se rechaza (queda
   * en la bitácora); si es VÁLIDA pasa a ser el documento oficial; si NO es CONCLUYENTE se
   * guarda y puede revalidarse más tarde, pero no se declara válida.
   */
  async sign(id: string, file: Express.Multer.File | undefined, ctx: ActionContext) {
    const r = await this.scopedReport(id, ctx);
    if (r.status !== 'EMITIDO')
      throw new BusinessError('INFORME_NO_EMITIDO', 'Sólo se firma un informe emitido vigente');
    if (!file?.buffer?.length)
      throw new BusinessError('ARCHIVO_REQUERIDO', 'Adjunte el PDF firmado');
    if (detectFileType(file.buffer, file.originalname || 'firmado.pdf') !== 'application/pdf')
      throw new BusinessError('ARCHIVO_INVALIDO', 'El archivo firmado debe ser un PDF');
    const existing = await this.prisma.reportSignature.findMany({
      where: { reportId: id },
      select: { signerId: true, result: true },
    });
    if (existing.some((s) => s.result === 'NO_CONCLUYENTE'))
      throw new BusinessError(
        'FIRMA_PENDIENTE',
        'Hay una firma con validación no concluyente: revalídela antes de agregar otra',
      );
    if (existing.some((s) => s.signerId === ctx.actor.id && s.result === 'VALIDA'))
      throw new BusinessError('YA_FIRMADO', 'Usted ya firmó este informe');

    const o = await this.official(id);
    const { buffer: base } = await this.storage.read(o.fileId);
    const { report, certId } = await this.validate(file.buffer, base, ctx.actor.id);
    const hash = sha256(file.buffer);

    if (report.result === 'INVALIDA') {
      await this.audit.record({
        ...auditBase(ctx),
        module: 'firma',
        action: 'firma_rechazada',
        entity: 'test_report',
        entityId: id,
        after: {
          sha256: hash,
          fallas: report.checks.filter((c) => c.status === 'FALLA').map((c) => c.detail),
        },
      });
      throw new BusinessError(
        'FIRMA_INVALIDA',
        'La firma no es válida: ' +
          report.checks
            .filter((c) => c.status === 'FALLA')
            .map((c) => c.detail)
            .join('; '),
        422,
        report,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const last = await tx.reportSignature.findFirst({
        where: { reportId: id },
        orderBy: { sequence: 'desc' },
        select: { sequence: true, result: true },
      });
      // Otro firmante pudo agregar una firma mientras se validaba
      await tx.$executeRaw`SELECT id FROM test_reports WHERE id = ${id}::uuid FOR UPDATE`;
      if ((await this.official(id, tx)).sha256 !== o.sha256) throw new ConcurrencyError();
      if (await tx.reportSignature.count({ where: { reportId: id, result: 'NO_CONCLUYENTE' } }))
        throw new ConcurrencyError();
      const stored = await this.storage.save(tx, file.buffer, {
        originalName: `${r.code}-rev${r.revision}-firma-${(last?.sequence ?? 0) + 1}.pdf`,
        mimeType: 'application/pdf',
        createdById: ctx.actor.id,
      });
      const s = await tx.reportSignature.create({
        data: {
          reportId: id,
          sequence: (last?.sequence ?? 0) + 1,
          signerId: ctx.actor.id,
          signerCertificateId: certId,
          fileId: stored.id,
          sha256: stored.sha256,
          baseSha256: o.sha256,
          result: report.result,
          checks: report as unknown as Prisma.InputJsonValue,
          certificateSubject: report.signer?.subject.slice(0, 1000) ?? null,
          claimedSigningTime: report.claimedSigningTime
            ? new Date(report.claimedSigningTime)
            : null,
          validatedAt: new Date(report.validatedAt),
        },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'firma',
          action: 'firmar',
          entity: 'test_report',
          entityId: id,
          after: {
            code: r.code,
            revision: r.revision,
            sequence: s.sequence,
            result: s.result,
            sha256: s.sha256,
            certificate: report.signer ? cn(report.signer.subject) : null,
          },
        },
        tx,
      );
      return { id: s.id, sequence: s.sequence, result: s.result, validation: report };
    });
  }

  /** Repite la validación de una firma NO CONCLUYENTE (p. ej. cuando la CRL ya está disponible). */
  async revalidate(signatureId: string, ctx: ActionContext) {
    const s = await this.prisma.reportSignature.findUnique({ where: { id: signatureId } });
    if (!s) throw new NotFoundException('Firma no encontrada');
    await this.scopedReport(s.reportId, ctx);
    if (
      s.signerId !== ctx.actor.id &&
      !hasPermission(ctx.actor.grants, 'firma:administrar', 'global')
    )
      throw new ForbiddenException('Sólo quien firmó o un administrador de firma la revalida');
    if (s.result !== 'NO_CONCLUYENTE')
      throw new BusinessError('FIRMA_VALIDADA', 'La validación de esta firma ya es definitiva');
    const r = await this.prisma.testReport.findUniqueOrThrow({ where: { id: s.reportId } });
    const prev = await this.prisma.reportSignature.findFirst({
      where: { reportId: s.reportId, sha256: s.baseSha256, result: 'VALIDA' },
    });
    const baseFile = prev?.fileId ?? r.fileId;
    if (!baseFile) throw new BusinessError('INFORME_SIN_PDF', 'El informe no tiene PDF emitido');
    const [{ buffer: pdf }, { buffer: base }] = await Promise.all([
      this.storage.read(s.fileId),
      this.storage.read(baseFile),
    ]);
    const { report } = await this.validate(pdf, base, s.signerId);
    await this.prisma.$transaction(async (tx) => {
      const n = await tx.reportSignature.updateMany({
        where: { id: s.id, result: 'NO_CONCLUYENTE' },
        data: {
          result: report.result,
          checks: report as unknown as Prisma.InputJsonValue,
          validatedAt: new Date(report.validatedAt),
        },
      });
      if (!n.count) throw new ConcurrencyError();
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'firma',
          action: 'revalidar',
          entity: 'test_report',
          entityId: s.reportId,
          before: { result: s.result },
          after: { sequence: s.sequence, result: report.result },
        },
        tx,
      );
    });
    return { result: report.result, validation: report };
  }

  async signedFile(signatureId: string, ctx: ActionContext) {
    const s = await this.prisma.reportSignature.findUnique({
      where: { id: signatureId },
      include: { report: { select: { code: true, revision: true } } },
    });
    if (!s) throw new NotFoundException('Firma no encontrada');
    await this.scopedReport(s.reportId, ctx);
    const { buffer } = await this.storage.read(s.fileId);
    await this.audit.record({
      ...auditBase(ctx),
      module: 'informes',
      action: 'descargar',
      entity: 'test_report',
      entityId: s.reportId,
      after: { sequence: s.sequence, sha256: s.sha256 },
    });
    return {
      filename: `${s.report.code}-rev${s.report.revision}-firma-${s.sequence}${s.result === 'VALIDA' ? '' : `-${s.result}`}.pdf`,
      buffer,
    };
  }
}
