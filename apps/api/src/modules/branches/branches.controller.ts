import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
  PartialType,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ConcurrencyError } from '../../common/http/errors';
import { clientIp, type AppRequest } from '../../common/http/request-context';
import { AuditService } from '../audit/audit.service';
import { Req, RequirePermission } from '../auth/decorators';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

class CreateBranchDto {
  @ApiProperty({ example: 'STGO' })
  @Matches(/^[A-Z0-9-]{2,20}$/, { message: 'Código: mayúsculas, números y guion (2 a 20)' })
  code: string;
  @ApiProperty({ example: 'Casa matriz Santiago' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  name: string;
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  address?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(80) commune?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(80) city?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(80) region?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[+\d\s()-]{6,30}$/) phone?: string;
}

class UpdateBranchDto extends PartialType(CreateBranchDto) {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() active?: boolean;
  @ApiProperty() @IsInt() @Min(1) version: number;
}

@ApiTags('Sucursales')
@ApiCookieAuth()
@Controller('branches')
export class BranchesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequirePermission('configuracion:ver')
  @ApiOperation({ summary: 'Listar sucursales' })
  async list() {
    const rows = await this.prisma.branch.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { users: true } } },
    });
    return rows.map(({ _count, ...b }) => ({ ...b, userCount: _count.users }));
  }

  @Post()
  @RequirePermission('configuracion:administrar', 'global')
  @ApiOperation({ summary: 'Crear sucursal' })
  create(@Body() dto: CreateBranchDto, @Req() req: AppRequest) {
    return this.prisma.$transaction(async (tx) => {
      const branch = await tx.branch.create({
        data: { ...dto, organizationId: req.user!.organizationId },
      });
      await this.audit.record(
        {
          userId: req.user!.id,
          ip: clientIp(req),
          module: 'configuracion',
          action: 'crear_sucursal',
          entity: 'Branch',
          entityId: branch.id,
          after: branch,
          correlationId: req.correlationId,
        },
        tx,
      );
      return branch;
    });
  }

  @Patch(':id')
  @RequirePermission('configuracion:administrar', 'global')
  @ApiOperation({ summary: 'Editar o desactivar sucursal' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBranchDto,
    @Req() req: AppRequest,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.branch.findUnique({ where: { id } });
      if (!before) throw new NotFoundException('Sucursal no encontrada');
      const { version, ...changes } = dto;
      const r = await tx.branch.updateMany({
        where: { id, version },
        data: { ...changes, version: { increment: 1 } },
      });
      if (r.count !== 1) throw new ConcurrencyError();
      const after = await tx.branch.findUniqueOrThrow({ where: { id } });
      await this.audit.record(
        {
          userId: req.user!.id,
          ip: clientIp(req),
          module: 'configuracion',
          action: 'editar_sucursal',
          entity: 'Branch',
          entityId: id,
          before,
          after,
          correlationId: req.correlationId,
        },
        tx,
      );
      return after;
    });
  }
}
