import { Controller, Get, NotFoundException, Param, StreamableFile } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StorageService } from '../../common/storage/storage.service';
import { Public } from '../auth/decorators';
import { SignaturesService } from './signatures.service';

const CODE = /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
const NOT_FOUND = 'No existe un informe emitido con ese código de verificación';

export interface VerificationSettings {
  mostrarCliente: boolean;
  permitirDescarga: boolean;
}
export const DEFAULT_VERIFICATION: VerificationSettings = {
  mostrarCliente: false,
  permitirDescarga: false,
};

const cn = (subject: string | null) =>
  subject ? (/(?:^|,\s*)CN=([^,]+)/.exec(subject)?.[1]?.trim() ?? null) : null;

/**
 * Portal público de verificación. Sólo informa lo necesario para comprobar un informe:
 * estado, emisión, huellas SHA-256 y firmas. El cliente y la descarga son configurables
 * (Configuración → Verificación pública) y están desactivados por defecto.
 */
@ApiTags('Verificación pública')
@Controller('public/verification')
export class VerificationController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly signatures: SignaturesService,
  ) {}

  private async settings(): Promise<VerificationSettings> {
    const s = await this.prisma.systemSetting.findUnique({ where: { key: 'verificacion' } });
    return { ...DEFAULT_VERIFICATION, ...((s?.value as Partial<VerificationSettings>) ?? {}) };
  }

  private async find(code: string) {
    const c = code.trim().toUpperCase();
    if (!CODE.test(c)) throw new NotFoundException(NOT_FOUND);
    const r = await this.prisma.testReport.findUnique({
      where: { verificationCode: c },
      select: {
        id: true,
        code: true,
        revision: true,
        title: true,
        status: true,
        issuedAt: true,
        cancelledAt: true,
        sha256: true,
        verificationCode: true,
        issuedBy: { select: { fullName: true } },
        workOrder: { select: { client: { select: { legalName: true } } } },
        supersededBy: {
          select: { code: true, revision: true, status: true, issuedAt: true },
        },
        signatures: {
          orderBy: { sequence: 'asc' },
          select: {
            sequence: true,
            result: true,
            sha256: true,
            certificateSubject: true,
            claimedSigningTime: true,
            validatedAt: true,
            signer: { select: { fullName: true } },
          },
        },
      },
    });
    if (!r || r.status === 'BORRADOR' || !r.issuedAt) throw new NotFoundException(NOT_FOUND);
    return r;
  }

  @Get(':code')
  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Verificar un informe por su código (público)' })
  async verify(@Param('code') code: string) {
    const r = await this.find(code);
    const cfg = await this.settings();
    const org = await this.prisma.systemSetting.findUnique({ where: { key: 'organizacion' } });
    const orgName = (org?.value as { legalName?: string } | undefined)?.legalName ?? null;
    const valid = r.signatures.filter((s) => s.result === 'VALIDA');
    const official = valid.length ? valid[valid.length - 1]!.sha256 : r.sha256;
    return {
      code: r.code,
      revision: r.revision,
      title: r.title,
      status: r.status,
      issuedAt: r.issuedAt,
      issuedBy: r.issuedBy?.fullName ?? null,
      cancelledAt: r.cancelledAt,
      laboratory: orgName,
      client: cfg.mostrarCliente ? r.workOrder.client.legalName : null,
      supersededBy:
        r.supersededBy && r.supersededBy.status !== 'BORRADOR'
          ? {
              code: r.supersededBy.code,
              revision: r.supersededBy.revision,
              issuedAt: r.supersededBy.issuedAt,
            }
          : null,
      issuedSha256: r.sha256,
      officialSha256: official,
      /** Todas las versiones legítimas del PDF (emitido y cada firma válida), para comparar. */
      knownFiles: [
        { kind: 'EMITIDO', sha256: r.sha256 },
        ...valid.map((s) => ({ kind: `FIRMA_${s.sequence}`, sha256: s.sha256 })),
      ],
      signatures: r.signatures.map((s) => ({
        sequence: s.sequence,
        signer: s.signer.fullName,
        certificate: cn(s.certificateSubject),
        result: s.result,
        claimedSigningTime: s.claimedSigningTime,
        validatedAt: s.validatedAt,
      })),
      downloadAllowed: cfg.permitirDescarga && r.status === 'EMITIDO',
    };
  }

  @Get(':code/pdf')
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Descargar el PDF oficial (sólo si la configuración lo permite)' })
  async download(@Param('code') code: string) {
    const r = await this.find(code);
    if (!(await this.settings()).permitirDescarga || r.status !== 'EMITIDO')
      throw new NotFoundException('La descarga pública no está habilitada');
    const o = await this.signatures.official(r.id);
    const { buffer } = await this.storage.read(o.fileId);
    return new StreamableFile(buffer, {
      type: 'application/pdf',
      disposition: `attachment; filename="${r.code}-rev${r.revision}.pdf"`,
      length: buffer.length,
    });
  }
}
