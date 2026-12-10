import {
  Body,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
  PartialType,
} from '@nestjs/swagger';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
  Validate,
} from 'class-validator';
import { normalizeRut } from '@atylab/validation';
import { Prisma } from '../../generated/prisma/client';
import { APP_ENV, type AppEnv } from '../../config/env';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ConcurrencyError } from '../../common/http/errors';
import { actionContext, auditBase } from '../../common/http/action-context';
import { orderBy, PageQueryDto, paginate } from '../../common/http/pagination';
import type { AppRequest } from '../../common/http/request-context';
import { decrypt, encrypt } from '../../common/security/crypto';
import { PHONE_REGEX, RutConstraint, Trim, TrimToNull } from '../../common/http/dto-helpers';
import { AuditService } from '../audit/audit.service';
import { Req, RequirePermission } from '../auth/decorators';

class CreateSupplierDto {
  @ApiProperty() @Validate(RutConstraint) @IsString() rut: string;
  @ApiProperty() @Trim() @IsString() @MinLength(2) @MaxLength(200) legalName: string;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(200) tradeName?:
    | string
    | null;
  @ApiPropertyOptional({ description: 'Servicios que provee (p. ej. calibración, mantenimiento)' })
  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(1000)
  services?: string | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(160) contactName?:
    | string
    | null;
  @ApiPropertyOptional()
  @IsOptional()
  @TrimToNull()
  @IsEmail({}, { message: 'Correo inválido' })
  contactEmail?: string | null;
  @ApiPropertyOptional()
  @IsOptional()
  @TrimToNull()
  @Matches(PHONE_REGEX, { message: 'Teléfono inválido' })
  contactPhone?: string | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(200) address?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(2000) notes?:
    | string
    | null;
}
class UpdateSupplierDto extends PartialType(CreateSupplierDto) {
  @ApiPropertyOptional({ enum: ['ACTIVO', 'INACTIVO'] })
  @IsOptional()
  @IsIn(['ACTIVO', 'INACTIVO'])
  status?: 'ACTIVO' | 'INACTIVO';
  @ApiProperty() @IsInt() @Min(1) version: number;
}
class BankDataDto {
  @ApiProperty() @Trim() @IsString() @MinLength(2) @MaxLength(80) bank: string;
  @ApiProperty({ enum: ['CORRIENTE', 'VISTA', 'AHORRO'] })
  @IsIn(['CORRIENTE', 'VISTA', 'AHORRO'])
  accountType: string;
  @ApiProperty()
  @Matches(/^[0-9-]{4,30}$/, { message: 'Número de cuenta inválido' })
  accountNumber: string;
  @ApiProperty() @Trim() @IsString() @MaxLength(200) holderName: string;
  @ApiProperty() @Validate(RutConstraint) @IsString() holderRut: string;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsEmail() paymentEmail?: string | null;
}

@ApiTags('Proveedores')
@ApiCookieAuth()
@Controller('suppliers')
export class SuppliersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  private strip<T extends { bankDataEnc: string | null }>(s: T) {
    const { bankDataEnc, ...rest } = s;
    return { ...rest, hasBankData: !!bankDataEnc };
  }

  @Get()
  @RequirePermission('administracion:ver')
  @ApiOperation({ summary: 'Listar proveedores (sin datos bancarios)' })
  async list(@Query() q: PageQueryDto) {
    const where: Prisma.SupplierWhereInput = q.q
      ? {
          OR: [
            { legalName: { contains: q.q, mode: 'insensitive' } },
            { services: { contains: q.q, mode: 'insensitive' } },
            { rut: { contains: q.q.replace(/\./g, '') } },
          ],
        }
      : {};
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.supplier.findMany({
        where,
        orderBy: orderBy(q.sort, ['legalName', 'createdAt'] as const, { legalName: 'asc' }),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.supplier.count({ where }),
    ]);
    return paginate(
      rows.map((r) => this.strip(r)),
      total,
      q,
    );
  }

  @Get(':id')
  @RequirePermission('administracion:ver')
  @ApiOperation({ summary: 'Ficha de proveedor' })
  async get(@Param('id', ParseUUIDPipe) id: string) {
    const s = await this.prisma.supplier.findUnique({ where: { id } });
    if (!s) throw new NotFoundException('Proveedor no encontrado');
    return this.strip(s);
  }

  @Post()
  @RequirePermission('administracion:crear')
  @ApiOperation({ summary: 'Crear proveedor' })
  create(@Body() dto: CreateSupplierDto, @Req() req: AppRequest) {
    const ctx = actionContext(req);
    return this.prisma.$transaction(async (tx) => {
      const s = await tx.supplier.create({ data: { ...dto, rut: normalizeRut(dto.rut) } });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'administracion',
          action: 'crear_proveedor',
          entity: 'Supplier',
          entityId: s.id,
          after: this.strip(s),
        },
        tx,
      );
      return this.strip(s);
    });
  }

  @Patch(':id')
  @RequirePermission('administracion:editar')
  @ApiOperation({ summary: 'Editar proveedor' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSupplierDto,
    @Req() req: AppRequest,
  ) {
    const ctx = actionContext(req);
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.supplier.findUnique({ where: { id } });
      if (!before) throw new NotFoundException('Proveedor no encontrado');
      const { version, ...changes } = dto;
      const r = await tx.supplier.updateMany({
        where: { id, version },
        data: {
          ...changes,
          rut: changes.rut ? normalizeRut(changes.rut) : undefined,
          version: { increment: 1 },
        },
      });
      if (r.count !== 1) throw new ConcurrencyError();
      const after = await tx.supplier.findUniqueOrThrow({ where: { id } });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'administracion',
          action: 'editar_proveedor',
          entity: 'Supplier',
          entityId: id,
          before: this.strip(before),
          after: this.strip(after),
        },
        tx,
      );
      return this.strip(after);
    });
  }

  /** Datos bancarios: acceso restringido; cada consulta queda registrada en la bitácora. */
  @Get(':id/bank-data')
  @RequirePermission('administracion:administrar', 'global')
  @ApiOperation({ summary: 'Ver datos bancarios (acceso restringido y auditado)' })
  async bankData(@Param('id', ParseUUIDPipe) id: string, @Req() req: AppRequest) {
    const s = await this.prisma.supplier.findUnique({
      where: { id },
      select: { bankDataEnc: true },
    });
    if (!s) throw new NotFoundException('Proveedor no encontrado');
    await this.audit.record({
      ...auditBase(actionContext(req)),
      module: 'administracion',
      action: 'ver_datos_bancarios',
      entity: 'Supplier',
      entityId: id,
    });
    return s.bankDataEnc ? JSON.parse(decrypt(s.bankDataEnc, this.env.mfaEncryptionKey)) : null;
  }

  @Put(':id/bank-data')
  @RequirePermission('administracion:administrar', 'global')
  @ApiOperation({ summary: 'Registrar datos bancarios (cifrados)' })
  async setBankData(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: BankDataDto,
    @Req() req: AppRequest,
  ) {
    const ctx = actionContext(req);
    await this.prisma.$transaction(async (tx) => {
      if (!(await tx.supplier.findUnique({ where: { id } })))
        throw new NotFoundException('Proveedor no encontrado');
      await tx.supplier.update({
        where: { id },
        data: {
          bankDataEnc: encrypt(
            JSON.stringify({ ...dto, holderRut: normalizeRut(dto.holderRut) }),
            this.env.mfaEncryptionKey,
          ),
          version: { increment: 1 },
        },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'administracion',
          action: 'editar_datos_bancarios',
          entity: 'Supplier',
          entityId: id,
          reason: 'Datos bancarios actualizados (contenido cifrado, no se registra en bitácora)',
        },
        tx,
      );
    });
    return { ok: true };
  }
}
