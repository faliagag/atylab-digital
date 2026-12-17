import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { hasPermission } from '@atylab/permissions';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service';
import { BusinessError, ConcurrencyError } from '../../common/http/errors';
import { orderBy, paginate } from '../../common/http/pagination';
import { auditBase, type ActionContext } from '../../common/http/action-context';
import {
  detectFileType,
  MAX_UPLOAD_BYTES,
  StorageService,
} from '../../common/storage/storage.service';
import { AuditService } from '../audit/audit.service';
import { chileToday } from '../equipment/fitness';
import type {
  ApproveVersionDto,
  DocumentDto,
  DocumentQueryDto,
  RejectVersionDto,
  UpdateDocumentDto,
  VersionUploadDto,
} from './documents.dto';

const person = { select: { id: true, fullName: true } } as const;
const FILE = {
  select: { id: true, originalName: true, mimeType: true, size: true, sha256: true },
} as const;

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  async list(q: DocumentQueryDto) {
    const where: Prisma.ControlledDocumentWhereInput = {
      type: q.type,
      active: q.active === undefined ? undefined : q.active === 'true',
      ...(q.q
        ? {
            OR: [
              { code: { contains: q.q, mode: 'insensitive' } },
              { title: { contains: q.q, mode: 'insensitive' } },
              { area: { contains: q.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.controlledDocument.findMany({
        where,
        orderBy: orderBy(q.sort, ['code', 'title', 'type', 'updatedAt'] as const, { code: 'asc' }),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          owner: person,
          versions: {
            where: { status: { in: ['VIGENTE', 'BORRADOR'] } },
            select: { id: true, number: true, status: true, effectiveAt: true, approvedAt: true },
          },
        },
      }),
      this.prisma.controlledDocument.count({ where }),
    ]);
    const today = chileToday();
    return paginate(
      rows.map(({ versions, ...d }) => {
        const current = versions.find((v) => v.status === 'VIGENTE') ?? null;
        const reviewDue =
          current?.effectiveAt && d.reviewMonths
            ? new Date(
                Date.UTC(
                  current.effectiveAt.getUTCFullYear(),
                  current.effectiveAt.getUTCMonth() + d.reviewMonths,
                  current.effectiveAt.getUTCDate(),
                ),
              )
            : null;
        return {
          ...d,
          current,
          pendingDrafts: versions.filter((v) => v.status === 'BORRADOR').length,
          reviewDue,
          reviewOverdue: !!reviewDue && reviewDue < today,
        };
      }),
      total,
      q,
    );
  }

  async get(id: string) {
    const d = await this.prisma.controlledDocument.findUnique({
      where: { id },
      include: {
        owner: person,
        versions: {
          orderBy: { number: 'desc' },
          include: { file: FILE, createdBy: person, approvedBy: person },
        },
      },
    });
    if (!d) throw new NotFoundException('Documento no encontrado');
    return d;
  }

  private async checkOwner(tx: Tx, ownerId?: string | null) {
    if (!ownerId) return;
    const u = await tx.user.findFirst({ where: { id: ownerId, type: 'INTERNO' } });
    if (!u)
      throw new BusinessError('RESPONSABLE_INVALIDO', 'El responsable debe ser un usuario interno');
  }

  async create(dto: DocumentDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      if (await tx.controlledDocument.findUnique({ where: { code: dto.code } }))
        throw new BusinessError(
          'CODIGO_DUPLICADO',
          `Ya existe un documento con el código ${dto.code}`,
        );
      await this.checkOwner(tx, dto.ownerId);
      const d = await tx.controlledDocument.create({
        data: {
          ...dto,
          area: dto.area ?? null,
          ownerId: dto.ownerId ?? null,
          createdById: ctx.actor.id,
        },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'documentos',
          action: 'crear',
          entity: 'controlled_document',
          entityId: d.id,
          after: d,
        },
        tx,
      );
      return d;
    });
  }

  async update(id: string, dto: UpdateDocumentDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const d = await tx.controlledDocument.findUnique({ where: { id } });
      if (!d) throw new NotFoundException('Documento no encontrado');
      if (d.version !== dto.version) throw new ConcurrencyError();
      const { version: _v, code, ...data } = dto;
      if (code && code !== d.code)
        throw new BusinessError('CODIGO_INMUTABLE', 'El código de un documento no se cambia');
      await this.checkOwner(tx, data.ownerId);
      const u = await tx.controlledDocument.update({
        where: { id },
        data: { ...data, version: { increment: 1 } },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'documentos',
          action: 'editar',
          entity: 'controlled_document',
          entityId: id,
          before: d,
          after: u,
        },
        tx,
      );
      return u;
    });
  }

  /** Sube una nueva versión en borrador. El tipo real del archivo se valida por su contenido. */
  async addVersion(
    id: string,
    file: { buffer: Buffer; originalname: string; size: number } | undefined,
    dto: VersionUploadDto,
    ctx: ActionContext,
  ) {
    if (!file) throw new BusinessError('ARCHIVO_REQUERIDO', 'Adjunte el archivo de la versión');
    if (file.size > MAX_UPLOAD_BYTES)
      throw new BusinessError('ARCHIVO_GRANDE', 'El archivo supera el máximo de 20 MB');
    const name = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const mimeType = detectFileType(file.buffer, name);
    return this.prisma.$transaction(async (tx) => {
      const d = await tx.controlledDocument.findUnique({ where: { id } });
      if (!d) throw new NotFoundException('Documento no encontrado');
      if (!d.active) throw new BusinessError('DOCUMENTO_RETIRADO', 'El documento está retirado');
      const last = await tx.documentVersion.findFirst({
        where: { documentId: id },
        orderBy: { number: 'desc' },
      });
      if (last?.status === 'BORRADOR')
        throw new BusinessError(
          'BORRADOR_PENDIENTE',
          `La versión ${last.number} está pendiente de aprobación: apruébela o recházela primero`,
        );
      const stored = await this.storage.save(tx, file.buffer, {
        originalName: name,
        mimeType,
        createdById: ctx.actor.id,
      });
      const v = await tx.documentVersion.create({
        data: {
          documentId: id,
          number: (last?.number ?? 0) + 1,
          fileId: stored.id,
          changeSummary: dto.changeSummary,
          createdById: ctx.actor.id,
        },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'documentos',
          action: 'nueva_version',
          entity: 'document_version',
          entityId: v.id,
          after: { code: d.code, number: v.number, sha256: stored.sha256 },
        },
        tx,
      );
      return v;
    });
  }

  private async lockVersion(tx: Tx, versionId: string, version: number) {
    const v = await tx.documentVersion.findUnique({
      where: { id: versionId },
      include: { document: true },
    });
    if (!v) throw new NotFoundException('Versión no encontrada');
    if (v.version !== version) throw new ConcurrencyError();
    if (v.status !== 'BORRADOR')
      throw new BusinessError('VERSION_NO_PENDIENTE', 'La versión ya fue revisada');
    return v;
  }

  /** Aprueba la versión (persona distinta de quien la subió): pasa a VIGENTE y la anterior a OBSOLETA. */
  async approve(versionId: string, dto: ApproveVersionDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const v = await this.lockVersion(tx, versionId, dto.version);
      if (v.createdById === ctx.actor.id)
        throw new ForbiddenException(
          'La versión la aprueba una persona distinta de quien la subió',
        );
      const effectiveAt = dto.effectiveAt ? new Date(`${dto.effectiveAt}T00:00:00Z`) : chileToday();
      const previous = await tx.documentVersion.findFirst({
        where: { documentId: v.documentId, status: 'VIGENTE' },
      });
      if (previous)
        await tx.documentVersion.update({
          where: { id: previous.id },
          data: { status: 'OBSOLETA', obsoletedAt: new Date(), version: { increment: 1 } },
        });
      const u = await tx.documentVersion.update({
        where: { id: versionId },
        data: {
          status: 'VIGENTE',
          approvedById: ctx.actor.id,
          approvedAt: new Date(),
          effectiveAt,
          version: { increment: 1 },
        },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'documentos',
          action: 'aprobar',
          entity: 'document_version',
          entityId: versionId,
          after: { code: v.document.code, number: v.number, obsoleta: previous?.number ?? null },
        },
        tx,
      );
      return u;
    });
  }

  async reject(versionId: string, dto: RejectVersionDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const v = await this.lockVersion(tx, versionId, dto.version);
      const u = await tx.documentVersion.update({
        where: { id: versionId },
        data: { status: 'RECHAZADA', rejectReason: dto.reason, version: { increment: 1 } },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'documentos',
          action: 'rechazar',
          entity: 'document_version',
          entityId: versionId,
          reason: dto.reason,
          after: { code: v.document.code, number: v.number },
        },
        tx,
      );
      return u;
    });
  }

  /** Retira el documento: su versión vigente queda obsoleta. */
  async retire(id: string, dto: RejectVersionDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const d = await tx.controlledDocument.findUnique({ where: { id } });
      if (!d) throw new NotFoundException('Documento no encontrado');
      if (d.version !== dto.version) throw new ConcurrencyError();
      if (!d.active) throw new BusinessError('DOCUMENTO_RETIRADO', 'El documento ya está retirado');
      await tx.documentVersion.updateMany({
        where: { documentId: id, status: 'VIGENTE' },
        data: { status: 'OBSOLETA', obsoletedAt: new Date(), version: { increment: 1 } },
      });
      await tx.documentVersion.updateMany({
        where: { documentId: id, status: 'BORRADOR' },
        data: {
          status: 'RECHAZADA',
          rejectReason: `Documento retirado: ${dto.reason}`,
          version: { increment: 1 },
        },
      });
      const u = await tx.controlledDocument.update({
        where: { id },
        data: { active: false, version: { increment: 1 } },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'documentos',
          action: 'retirar',
          entity: 'controlled_document',
          entityId: id,
          reason: dto.reason,
        },
        tx,
      );
      return u;
    });
  }

  /**
   * Descarga de una versión (ver reglas abajo). Cada descarga queda en la bitácora.
   */
  async download(versionId: string, ctx: ActionContext) {
    const v = await this.prisma.documentVersion.findUnique({
      where: { id: versionId },
      include: { document: true },
    });
    if (!v) throw new NotFoundException('Versión no encontrada');
    const grants = ctx.actor.grants;
    // La versión vigente está disponible para todo el personal que ve documentos (puntos de uso);
    // las obsoletas requieren `documentos:descargar`; borradores y rechazadas, su autor o quien aprueba.
    const allowed =
      v.status === 'VIGENTE'
        ? true
        : v.status === 'OBSOLETA'
          ? hasPermission(grants, 'documentos:descargar', 'propio')
          : v.createdById === ctx.actor.id || hasPermission(grants, 'documentos:aprobar', 'propio');
    if (!allowed) throw new ForbiddenException('No tiene permiso para descargar esta versión');
    const { file, buffer } = await this.storage.read(v.fileId);
    await this.audit.record({
      ...auditBase(ctx),
      module: 'documentos',
      action: 'descargar',
      entity: 'document_version',
      entityId: versionId,
      after: { code: v.document.code, number: v.number, status: v.status },
    });
    const ext = file.originalName.includes('.') ? file.originalName.split('.').pop() : 'bin';
    const suffix = v.status === 'VIGENTE' ? '' : `-${v.status}`;
    return {
      filename: `${v.document.code}-v${v.number}${suffix}.${ext}`,
      mimeType: file.mimeType,
      buffer,
    };
  }
}
