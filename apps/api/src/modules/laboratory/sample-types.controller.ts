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
import { actionContext, auditBase } from '../../common/http/action-context';
import type { AppRequest } from '../../common/http/request-context';
import { Trim, TrimToNull } from '../../common/http/dto-helpers';
import { AuditService } from '../audit/audit.service';
import { Req, RequirePermission } from '../auth/decorators';

class SampleTypeDto {
  @ApiProperty({ example: 'HOR-CIL' })
  @Matches(/^[A-Z0-9][A-Z0-9.-]{1,29}$/, { message: 'Código: mayúsculas, números, punto y guion' })
  code: string;
  @ApiProperty() @Trim() @IsString() @MinLength(3) @MaxLength(160) name: string;
  @ApiProperty({ example: 'Hormigón' })
  @Trim()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  material: string;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(2000) description?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(2000) requirements?:
    | string
    | null;
}
class UpdateSampleTypeDto extends PartialType(SampleTypeDto) {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() active?: boolean;
  @ApiProperty() @IsInt() @Min(1) version: number;
}

@ApiTags('Laboratorio: tipos de muestra')
@ApiCookieAuth()
@Controller('sample-types')
export class SampleTypesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequirePermission('muestras:ver')
  @ApiOperation({ summary: 'Tipos de muestra' })
  list() {
    return this.prisma.sampleType.findMany({
      orderBy: [{ active: 'desc' }, { material: 'asc' }, { name: 'asc' }],
    });
  }

  @Post()
  @RequirePermission('laboratorio:administrar', 'global')
  @ApiOperation({ summary: 'Crear tipo de muestra' })
  create(@Body() dto: SampleTypeDto, @Req() req: AppRequest) {
    const ctx = actionContext(req);
    return this.prisma.$transaction(async (tx) => {
      const t = await tx.sampleType.create({ data: dto });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'laboratorio',
          action: 'crear',
          entity: 'SampleType',
          entityId: t.id,
          after: t,
        },
        tx,
      );
      return t;
    });
  }

  @Patch(':id')
  @RequirePermission('laboratorio:administrar', 'global')
  @ApiOperation({ summary: 'Editar tipo de muestra' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSampleTypeDto,
    @Req() req: AppRequest,
  ) {
    const ctx = actionContext(req);
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.sampleType.findUnique({ where: { id } });
      if (!before) throw new NotFoundException('Tipo de muestra no encontrado');
      const { version, ...data } = dto;
      const r = await tx.sampleType.updateMany({
        where: { id, version },
        data: { ...data, version: { increment: 1 } },
      });
      if (r.count !== 1) throw new ConcurrencyError();
      const after = await tx.sampleType.findUniqueOrThrow({ where: { id } });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'laboratorio',
          action: 'editar',
          entity: 'SampleType',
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
