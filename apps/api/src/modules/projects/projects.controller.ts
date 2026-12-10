import {
  BadRequestException,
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
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { BusinessError, ConcurrencyError } from '../../common/http/errors';
import { actionContext, auditBase } from '../../common/http/action-context';
import { orderBy, PageQueryDto, paginate } from '../../common/http/pagination';
import type { AppRequest } from '../../common/http/request-context';
import { Trim, TrimToNull } from '../../common/http/dto-helpers';
import { nextFolio } from '../../common/sequences';
import { AuditService } from '../audit/audit.service';
import { Req, RequirePermission } from '../auth/decorators';

const STATUSES = ['PLANIFICADA', 'ACTIVA', 'SUSPENDIDA', 'FINALIZADA', 'ANULADA'] as const;

class CreateProjectDto {
  @ApiProperty() @Trim() @IsString() @MinLength(3) @MaxLength(200) name: string;
  @ApiProperty() @IsUUID() clientId: string;
  @ApiPropertyOptional({ description: 'Mandante' })
  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(200)
  principal?: string | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(200) contractor?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(200) address?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(80) commune?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(80) region?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @IsUUID() responsibleId?: string | null;
  @ApiPropertyOptional({ example: '2026-12-15' }) @IsOptional() @IsDateString() startDate?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @IsDateString() endDate?: string | null;
  @ApiPropertyOptional({ enum: STATUSES })
  @IsOptional()
  @IsIn(STATUSES)
  status?: (typeof STATUSES)[number];
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(2000) notes?:
    | string
    | null;
}
class UpdateProjectDto extends PartialType(OmitType(CreateProjectDto, ['clientId'] as const)) {
  @ApiProperty() @IsInt() @Min(1) version: number;
}
class ProjectQueryDto extends PageQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() clientId?: string;
  @ApiPropertyOptional({ enum: STATUSES }) @IsOptional() @IsIn(STATUSES) status?: string;
}

const toDate = (v?: string | null) =>
  v === undefined ? undefined : v === null ? null : new Date(`${v.slice(0, 10)}T00:00:00Z`);

@ApiTags('Obras y proyectos')
@ApiCookieAuth()
@Controller('projects')
export class ProjectsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequirePermission('obras:ver')
  @ApiOperation({ summary: 'Listar obras' })
  async list(@Query() q: ProjectQueryDto) {
    const where: Prisma.ProjectWhereInput = {
      clientId: q.clientId,
      status: q.status as never,
      ...(q.q
        ? {
            OR: [
              { name: { contains: q.q, mode: 'insensitive' } },
              { code: { contains: q.q, mode: 'insensitive' } },
              { principal: { contains: q.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.project.findMany({
        where,
        orderBy: orderBy(q.sort, ['code', 'name', 'startDate', 'createdAt'] as const, {
          createdAt: 'desc',
        }),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          client: { select: { id: true, legalName: true } },
          responsible: { select: { id: true, fullName: true } },
          _count: { select: { workOrders: true, quotations: true } },
        },
      }),
      this.prisma.project.count({ where }),
    ]);
    return paginate(rows, total, q);
  }

  @Get(':id')
  @RequirePermission('obras:ver')
  @ApiOperation({ summary: 'Ficha de obra con cotizaciones y órdenes relacionadas' })
  async get(@Param('id', ParseUUIDPipe) id: string) {
    const p = await this.prisma.project.findUnique({
      where: { id },
      include: {
        client: { select: { id: true, legalName: true, rut: true } },
        responsible: { select: { id: true, fullName: true } },
        quotations: {
          select: { id: true, folio: true, status: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
        },
        workOrders: {
          select: { id: true, folio: true, status: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!p) throw new NotFoundException('Obra no encontrada');
    return p;
  }

  @Post()
  @RequirePermission('obras:crear')
  @ApiOperation({ summary: 'Crear obra (código automático ATY-OB-AAAA-NNNN)' })
  create(@Body() dto: CreateProjectDto, @Req() req: AppRequest) {
    const ctx = actionContext(req);
    if (dto.startDate && dto.endDate && dto.endDate < dto.startDate)
      throw new BadRequestException('La fecha de término no puede ser anterior al inicio');
    return this.prisma.$transaction(async (tx) => {
      const client = await tx.client.findUnique({ where: { id: dto.clientId } });
      if (!client || client.status !== 'ACTIVO')
        throw new BusinessError('CLIENTE_INVALIDO', 'El cliente no existe o está inactivo');
      const code = await nextFolio(tx, 'OB');
      const p = await tx.project.create({
        data: { ...dto, code, startDate: toDate(dto.startDate), endDate: toDate(dto.endDate) },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'obras',
          action: 'crear',
          entity: 'Project',
          entityId: p.id,
          after: p,
        },
        tx,
      );
      return p;
    });
  }

  @Patch(':id')
  @RequirePermission('obras:editar')
  @ApiOperation({ summary: 'Editar obra (requiere versión)' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProjectDto,
    @Req() req: AppRequest,
  ) {
    const ctx = actionContext(req);
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.project.findUnique({ where: { id } });
      if (!before) throw new NotFoundException('Obra no encontrada');
      const { version, ...changes } = dto;
      const r = await tx.project.updateMany({
        where: { id, version },
        data: {
          ...changes,
          startDate: toDate(changes.startDate),
          endDate: toDate(changes.endDate),
          version: { increment: 1 },
        },
      });
      if (r.count !== 1) throw new ConcurrencyError();
      const after = await tx.project.findUniqueOrThrow({ where: { id } });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'obras',
          action: 'editar',
          entity: 'Project',
          entityId: id,
          before,
          after,
        },
        tx,
      );
      return after;
    });
  }
}
