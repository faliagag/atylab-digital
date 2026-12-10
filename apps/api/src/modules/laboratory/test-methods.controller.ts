import {
  Body,
  Controller,
  ForbiddenException,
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
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { calculate, validateDefinition, type CalculationDef } from '@atylab/calculations';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { BusinessError, ConcurrencyError } from '../../common/http/errors';
import { actionContext, auditBase } from '../../common/http/action-context';
import { orderBy, PageQueryDto, paginate } from '../../common/http/pagination';
import type { AppRequest } from '../../common/http/request-context';
import { Trim, TrimToNull } from '../../common/http/dto-helpers';
import { AuditService } from '../audit/audit.service';
import { Req, RequirePermission } from '../auth/decorators';

const IDENT = /^[A-Za-z_][A-Za-z0-9_]{0,39}$/;
const NUM = /^-?\d+(\.\d+)?$/;

export class InputDefDto {
  @ApiProperty({ example: 'masa' })
  @Matches(IDENT, { message: 'Identificador: letras, números y _ (empieza con letra)' })
  key: string;
  @ApiProperty() @Trim() @IsString() @MinLength(1) @MaxLength(160) label: string;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(30) unit?:
    | string
    | null;
  @ApiPropertyOptional()
  @IsOptional()
  @TrimToNull()
  @Matches(NUM, { message: 'Mínimo no numérico' })
  min?: string | null;
  @ApiPropertyOptional()
  @IsOptional()
  @TrimToNull()
  @Matches(NUM, { message: 'Máximo no numérico' })
  max?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() required?: boolean;
}
export class OutputDefDto {
  @ApiProperty()
  @Matches(IDENT, { message: 'Identificador: letras, números y _ (empieza con letra)' })
  key: string;
  @ApiProperty() @Trim() @IsString() @MinLength(1) @MaxLength(160) label: string;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(30) unit?:
    | string
    | null;
  @ApiProperty({ example: 'carga / area' })
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  formula: string;
  @ApiProperty() @IsInt() @Min(0) @Max(10) decimals: number;
  @ApiPropertyOptional({ enum: ['HALF_UP', 'HALF_EVEN'] })
  @IsOptional()
  @IsIn(['HALF_UP', 'HALF_EVEN'])
  rounding?: 'HALF_UP' | 'HALF_EVEN';
  @ApiPropertyOptional() @IsOptional() @IsBoolean() reported?: boolean;
}
export class DefinitionDto {
  @ApiProperty({ type: [InputDefDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(60)
  @ValidateNested({ each: true })
  @Type(() => InputDefDto)
  inputs: InputDefDto[];
  @ApiProperty({ type: [OutputDefDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => OutputDefDto)
  outputs: OutputDefDto[];
}
class CreateMethodDto {
  @ApiProperty({ example: 'HOR-COMP' })
  @Matches(/^[A-Z0-9][A-Z0-9.-]{1,29}$/, { message: 'Código: mayúsculas, números, punto y guion' })
  code: string;
  @ApiProperty() @Trim() @IsString() @MinLength(3) @MaxLength(200) name: string;
  @ApiProperty({ example: 'Hormigón' })
  @Trim()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  area: string;
  @ApiPropertyOptional({
    description: 'Norma o procedimiento tal como lo aplica el laboratorio (con edición/año)',
  })
  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(300)
  normReference?: string | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(2000) description?:
    | string
    | null;
}
class UpdateMethodDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  name?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  area?: string;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(300) normReference?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(2000) description?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() active?: boolean;
  @ApiProperty() @IsInt() @Min(1) version: number;
}
class DraftDto {
  @ApiProperty({ type: DefinitionDto })
  @ValidateNested()
  @Type(() => DefinitionDto)
  definition: DefinitionDto;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(1000) changeReason?:
    | string
    | null;
}
class PreviewDto {
  @ApiProperty({ type: DefinitionDto })
  @ValidateNested()
  @Type(() => DefinitionDto)
  definition: DefinitionDto;
  @ApiProperty({ example: { masa: '12.5' } }) @IsObject() inputs: Record<string, string>;
}
class MethodQueryDto extends PageQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() area?: string;
}

/** Normaliza y valida la definición; devuelve un objeto plano listo para JSONB. */
export function normalizeDefinition(def: DefinitionDto): CalculationDef {
  const clean: CalculationDef = {
    inputs: def.inputs.map((i) => ({
      key: i.key,
      label: i.label,
      unit: i.unit ?? null,
      min: i.min ?? null,
      max: i.max ?? null,
      required: i.required ?? true,
    })),
    outputs: def.outputs.map((o) => ({
      key: o.key,
      label: o.label,
      unit: o.unit ?? null,
      formula: o.formula,
      decimals: o.decimals,
      rounding: o.rounding ?? 'HALF_UP',
      reported: o.reported ?? true,
    })),
  };
  const errors = validateDefinition(clean);
  if (errors.length)
    throw new BusinessError(
      'DEFINICION_INVALIDA',
      'La definición del método tiene errores',
      422,
      errors,
    );
  return clean;
}

@ApiTags('Laboratorio: métodos de ensayo')
@ApiCookieAuth()
@Controller('test-methods')
export class TestMethodsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequirePermission('ensayos:ver')
  @ApiOperation({ summary: 'Métodos con su versión vigente' })
  async list(@Query() q: MethodQueryDto) {
    const where: Prisma.TestMethodWhereInput = {
      area: q.area,
      ...(q.q
        ? {
            OR: [
              { code: { contains: q.q, mode: 'insensitive' } },
              { name: { contains: q.q, mode: 'insensitive' } },
              { normReference: { contains: q.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.testMethod.findMany({
        where,
        orderBy: orderBy(q.sort, ['code', 'name', 'area'] as const, { code: 'asc' }),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          versions: {
            select: { id: true, number: true, status: true },
            orderBy: { number: 'desc' },
          },
        },
      }),
      this.prisma.testMethod.count({ where }),
    ]);
    return paginate(
      rows.map(({ versions, ...m }) => ({
        ...m,
        currentVersion: versions.find((v) => v.status === 'VIGENTE') ?? null,
        hasDraft: versions.some((v) => v.status === 'BORRADOR'),
        versionCount: versions.length,
      })),
      total,
      q,
    );
  }

  @Get(':id')
  @RequirePermission('ensayos:ver')
  @ApiOperation({ summary: 'Método con todas sus versiones' })
  async get(@Param('id', ParseUUIDPipe) id: string) {
    const m = await this.prisma.testMethod.findUnique({
      where: { id },
      include: {
        versions: {
          orderBy: { number: 'desc' },
          include: { _count: { select: { testRuns: true } } },
        },
      },
    });
    if (!m) throw new NotFoundException('Método no encontrado');
    const userIds = [
      ...new Set(
        m.versions.flatMap((v) => [v.createdById, v.approvedById]).filter((x): x is string => !!x),
      ),
    ];
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, fullName: true },
    });
    const name = (uid: string | null) => users.find((u) => u.id === uid)?.fullName ?? null;
    return {
      ...m,
      versions: m.versions.map((v) => ({
        ...v,
        createdByName: name(v.createdById),
        approvedByName: name(v.approvedById),
      })),
    };
  }

  @Post()
  @RequirePermission('ensayos:administrar', 'global')
  @ApiOperation({ summary: 'Crear método (sin versiones)' })
  create(@Body() dto: CreateMethodDto, @Req() req: AppRequest) {
    const ctx = actionContext(req);
    return this.prisma.$transaction(async (tx) => {
      const m = await tx.testMethod.create({ data: dto });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'ensayos',
          action: 'crear',
          entity: 'TestMethod',
          entityId: m.id,
          after: m,
        },
        tx,
      );
      return m;
    });
  }

  @Patch(':id')
  @RequirePermission('ensayos:administrar', 'global')
  @ApiOperation({ summary: 'Editar datos generales del método' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMethodDto,
    @Req() req: AppRequest,
  ) {
    const ctx = actionContext(req);
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.testMethod.findUnique({ where: { id } });
      if (!before) throw new NotFoundException('Método no encontrado');
      const { version, ...data } = dto;
      const r = await tx.testMethod.updateMany({
        where: { id, version },
        data: { ...data, version: { increment: 1 } },
      });
      if (r.count !== 1) throw new ConcurrencyError();
      const after = await tx.testMethod.findUniqueOrThrow({ where: { id } });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'ensayos',
          action: 'editar',
          entity: 'TestMethod',
          entityId: id,
          before,
          after,
        },
        tx,
      );
      return after;
    });
  }

  @Post('preview')
  @RequirePermission('ensayos:ver')
  @ApiOperation({
    summary: 'Validar una definición y calcular con datos de prueba (no guarda nada)',
  })
  preview(@Body() dto: PreviewDto) {
    const def = normalizeDefinition(dto.definition);
    try {
      return calculate(def, dto.inputs);
    } catch (e) {
      throw new BusinessError('CALCULO_INVALIDO', (e as Error).message);
    }
  }

  /** Crea o reemplaza el borrador de la próxima versión. */
  @Post(':id/draft')
  @RequirePermission('ensayos:administrar', 'global')
  @ApiOperation({ summary: 'Guardar borrador de nueva versión' })
  saveDraft(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DraftDto, @Req() req: AppRequest) {
    const ctx = actionContext(req);
    const definition = normalizeDefinition(dto.definition);
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT 1 FROM test_methods WHERE id = ${id}::uuid FOR UPDATE`;
      const m = await tx.testMethod.findUnique({
        where: { id },
        include: { versions: { orderBy: { number: 'desc' }, take: 1 } },
      });
      if (!m) throw new NotFoundException('Método no encontrado');
      const last = m.versions[0];
      if (last && last.status !== 'BORRADOR' && !dto.changeReason)
        throw new BusinessError(
          'MOTIVO_REQUERIDO',
          'Indique el motivo del cambio respecto de la versión vigente',
        );
      const v =
        last?.status === 'BORRADOR'
          ? await tx.testMethodVersion.update({
              where: { id: last.id },
              data: {
                definition: definition as never,
                changeReason: dto.changeReason ?? last.changeReason,
                createdById: ctx.actor.id,
              },
            })
          : await tx.testMethodVersion.create({
              data: {
                methodId: id,
                number: (last?.number ?? 0) + 1,
                definition: definition as never,
                changeReason: dto.changeReason ?? null,
                createdById: ctx.actor.id,
              },
            });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'ensayos',
          action: 'editar',
          entity: 'TestMethodVersion',
          entityId: v.id,
          after: v,
          reason: dto.changeReason ?? null,
        },
        tx,
      );
      return v;
    });
  }

  /** Publica el borrador: pasa a vigente y la versión anterior queda obsoleta. Requiere un aprobador distinto de quien la redactó. */
  @Post(':id/versions/:versionId/publish')
  @RequirePermission('ensayos:aprobar', 'global')
  @ApiOperation({ summary: 'Aprobar y publicar versión' })
  publish(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('versionId', ParseUUIDPipe) versionId: string,
    @Req() req: AppRequest,
  ) {
    const ctx = actionContext(req);
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT 1 FROM test_methods WHERE id = ${id}::uuid FOR UPDATE`;
      const v = await tx.testMethodVersion.findUnique({ where: { id: versionId } });
      if (!v || v.methodId !== id) throw new NotFoundException('Versión no encontrada');
      if (v.status !== 'BORRADOR')
        throw new BusinessError('ESTADO_INVALIDO', 'Sólo se publica una versión en borrador');
      if (v.createdById === ctx.actor.id)
        throw new ForbiddenException(
          'La versión debe ser aprobada por una persona distinta de quien la redactó',
        );
      normalizeDefinition(v.definition as unknown as DefinitionDto);
      await tx.testMethodVersion.updateMany({
        where: { methodId: id, status: 'VIGENTE' },
        data: { status: 'OBSOLETA' },
      });
      const after = await tx.testMethodVersion.update({
        where: { id: versionId },
        data: { status: 'VIGENTE', approvedById: ctx.actor.id, approvedAt: new Date() },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'ensayos',
          action: 'aprobar',
          entity: 'TestMethodVersion',
          entityId: versionId,
          before: { status: 'BORRADOR' },
          after: { status: 'VIGENTE', number: after.number },
        },
        tx,
      );
      return after;
    });
  }
}
