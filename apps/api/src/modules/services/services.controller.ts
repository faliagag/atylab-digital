import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service';
import { BusinessError, ConcurrencyError } from '../../common/http/errors';
import { actionContext, auditBase } from '../../common/http/action-context';
import { orderBy, PageQueryDto, paginate } from '../../common/http/pagination';
import type { AppRequest } from '../../common/http/request-context';
import { Trim, TrimToNull } from '../../common/http/dto-helpers';
import { AuditService } from '../audit/audit.service';
import { Req, RequirePermission } from '../auth/decorators';

class CreateServiceDto {
  @ApiProperty({ example: 'ENS-HOR-001' })
  @Matches(/^[A-Z0-9][A-Z0-9.-]{1,29}$/, { message: 'Código: mayúsculas, números, punto y guion' })
  code: string;
  @ApiProperty() @Trim() @IsString() @MinLength(3) @MaxLength(200) name: string;
  @ApiProperty({ example: 'Hormigón' })
  @Trim()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  category: string;
  @ApiProperty({ example: 'muestra' })
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  unit: string;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(2000) description?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(365) estimatedDays?: number | null;
  @ApiPropertyOptional({ description: 'Norma o método de referencia' })
  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(200)
  methodReference?: string | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(2000) requirements?:
    | string
    | null;
  @ApiPropertyOptional()
  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(2000)
  commercialConditions?: string | null;
  @ApiPropertyOptional({ description: 'Precio neto inicial en CLP (entero)' })
  @IsOptional()
  @IsInt()
  @Min(0)
  initialPrice?: number;
}
class UpdateServiceDto extends PartialType(CreateServiceDto) {
  @ApiPropertyOptional({ enum: ['ACTIVO', 'INACTIVO'] })
  @IsOptional()
  @IsIn(['ACTIVO', 'INACTIVO'])
  status?: 'ACTIVO' | 'INACTIVO';
  @ApiProperty() @IsInt() @Min(1) version: number;
}
class PriceDto {
  @ApiProperty({ description: 'Precio neto CLP (entero)' }) @IsInt() @Min(0) price: number;
  @ApiProperty({ example: '2027-01-01', description: 'Vigente desde (fecha)' })
  @IsDateString()
  validFrom: string;
}
class ServiceQueryDto extends PageQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() category?: string;
  @ApiPropertyOptional({ enum: ['ACTIVO', 'INACTIVO'] })
  @IsOptional()
  @IsIn(['ACTIVO', 'INACTIVO'])
  status?: 'ACTIVO' | 'INACTIVO';
}

/** Precio vigente a una fecha: el último con validFrom ≤ fecha. */
export async function currentPrice(db: Tx | PrismaService, serviceId: string, at = new Date()) {
  return db.servicePrice.findFirst({
    where: { serviceId, validFrom: { lte: at } },
    orderBy: [{ validFrom: 'desc' }, { createdAt: 'desc' }],
  });
}

@ApiTags('Catálogo de servicios')
@ApiCookieAuth()
@Controller('service-catalog')
export class ServicesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequirePermission('comercial:ver')
  @ApiOperation({ summary: 'Listar servicios con precio vigente' })
  async list(@Query() q: ServiceQueryDto) {
    const where: Prisma.ServiceCatalogWhereInput = {
      category: q.category,
      status: q.status,
      ...(q.q
        ? {
            OR: [
              { name: { contains: q.q, mode: 'insensitive' } },
              { code: { contains: q.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.serviceCatalog.findMany({
        where,
        orderBy: orderBy(q.sort, ['code', 'name', 'category'] as const, { code: 'asc' }),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.serviceCatalog.count({ where }),
    ]);
    const withPrices = await Promise.all(
      rows.map(async (s) => ({
        ...s,
        currentPrice: (await currentPrice(this.prisma, s.id))?.price ?? null,
      })),
    );
    return paginate(withPrices, total, q);
  }

  @Get('categories')
  @RequirePermission('comercial:ver')
  @ApiOperation({ summary: 'Categorías existentes' })
  async categories() {
    const rows = await this.prisma.serviceCatalog.findMany({
      distinct: ['category'],
      select: { category: true },
      orderBy: { category: 'asc' },
    });
    return rows.map((r) => r.category);
  }

  @Get(':id')
  @RequirePermission('comercial:ver')
  @ApiOperation({ summary: 'Detalle con historial de precios' })
  async get(@Param('id', ParseUUIDPipe) id: string) {
    const s = await this.prisma.serviceCatalog.findUnique({
      where: { id },
      include: { prices: { orderBy: [{ validFrom: 'desc' }, { createdAt: 'desc' }] } },
    });
    if (!s) throw new NotFoundException('Servicio no encontrado');
    return { ...s, currentPrice: (await currentPrice(this.prisma, id))?.price ?? null };
  }

  @Post()
  @RequirePermission('comercial:crear')
  @ApiOperation({ summary: 'Crear servicio' })
  create(@Body() dto: CreateServiceDto, @Req() req: AppRequest) {
    const ctx = actionContext(req);
    const { initialPrice, ...data } = dto;
    return this.prisma.$transaction(async (tx) => {
      const s = await tx.serviceCatalog.create({ data });
      if (initialPrice !== undefined)
        await tx.servicePrice.create({
          data: {
            serviceId: s.id,
            price: initialPrice,
            validFrom: new Date(new Date().toISOString().slice(0, 10)),
            createdById: ctx.actor.id,
          },
        });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'comercial',
          action: 'crear_servicio',
          entity: 'ServiceCatalog',
          entityId: s.id,
          after: { ...s, initialPrice },
        },
        tx,
      );
      return s;
    });
  }

  @Patch(':id')
  @RequirePermission('comercial:editar')
  @ApiOperation({ summary: 'Editar servicio (el precio se cambia con /prices)' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateServiceDto,
    @Req() req: AppRequest,
  ) {
    const ctx = actionContext(req);
    const { version, initialPrice: _ignored, ...changes } = dto;
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.serviceCatalog.findUnique({ where: { id } });
      if (!before) throw new NotFoundException('Servicio no encontrado');
      const r = await tx.serviceCatalog.updateMany({
        where: { id, version },
        data: { ...changes, version: { increment: 1 } },
      });
      if (r.count !== 1) throw new ConcurrencyError();
      const after = await tx.serviceCatalog.findUniqueOrThrow({ where: { id } });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'comercial',
          action: 'editar_servicio',
          entity: 'ServiceCatalog',
          entityId: id,
          before,
          after,
        },
        tx,
      );
      return after;
    });
  }

  @Post(':id/prices')
  @RequirePermission('comercial:aprobar', 'global')
  @ApiOperation({
    summary: 'Registrar nuevo precio con fecha de vigencia (no modifica precios anteriores)',
  })
  addPrice(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PriceDto, @Req() req: AppRequest) {
    const ctx = actionContext(req);
    return this.prisma.$transaction(async (tx) => {
      const s = await tx.serviceCatalog.findUnique({ where: { id } });
      if (!s) throw new NotFoundException('Servicio no encontrado');
      if (s.status !== 'ACTIVO')
        throw new BusinessError('SERVICIO_INACTIVO', 'El servicio está inactivo');
      const price = await tx.servicePrice.create({
        data: {
          serviceId: id,
          price: dto.price,
          validFrom: new Date(`${dto.validFrom.slice(0, 10)}T00:00:00Z`),
          createdById: ctx.actor.id,
        },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'comercial',
          action: 'registrar_precio',
          entity: 'ServiceCatalog',
          entityId: id,
          after: price,
        },
        tx,
      );
      return price;
    });
  }
}
