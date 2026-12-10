import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsDateString, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { orderBy, PageQueryDto, paginate } from '../../common/http/pagination';
import { RequirePermission } from '../auth/decorators';
import { AuditService } from './audit.service';

class AuditQueryDto extends PageQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() userId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) module?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) entity?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) entityId?: string;
  @ApiPropertyOptional({ enum: ['EXITO', 'FALLIDO', 'DENEGADO'] })
  @IsOptional()
  @IsIn(['EXITO', 'FALLIDO', 'DENEGADO'])
  result?: 'EXITO' | 'FALLIDO' | 'DENEGADO';
  @ApiPropertyOptional({ description: 'Desde (ISO 8601)' })
  @IsOptional()
  @IsDateString()
  from?: string;
  @ApiPropertyOptional({ description: 'Hasta (ISO 8601)' })
  @IsOptional()
  @IsDateString()
  to?: string;
}

class LoginEventQueryDto extends PageQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() userId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() result?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() to?: string;
}

function dateRange(from?: string, to?: string) {
  if (!from && !to) return undefined;
  return { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to) } : {}) };
}

@ApiTags('Bitácora de auditoría')
@Controller()
export class AuditController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get('audit-logs')
  @RequirePermission('bitacora:ver', 'global')
  @ApiOperation({ summary: 'Consultar la bitácora de auditoría (sólo lectura)' })
  async list(@Query() q: AuditQueryDto) {
    const where: Prisma.AuditLogWhereInput = {
      userId: q.userId,
      module: q.module,
      entity: q.entity,
      entityId: q.entityId,
      result: q.result,
      occurredAt: dateRange(q.from, q.to),
      ...(q.q
        ? {
            OR: [
              { action: { contains: q.q, mode: 'insensitive' } },
              { reason: { contains: q.q, mode: 'insensitive' } },
              { entityId: q.q },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: orderBy(q.sort, ['occurredAt', 'module', 'action', 'entity'] as const, {
          occurredAt: 'desc',
        }),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: { user: { select: { id: true, fullName: true, email: true } } },
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return paginate(
      rows.map((r) => ({ ...r, sequence: r.sequence.toString() })),
      total,
      q,
    );
  }

  @Get('audit-logs/verify')
  @RequirePermission('bitacora:ver', 'global')
  @ApiOperation({ summary: 'Verificar la integridad de la cadena de hash de la bitácora' })
  @ApiOkResponse({ description: '{ valid, checked, firstInvalidSequence?, reason? }' })
  verify() {
    return this.audit.verifyChain();
  }

  @Get('login-events')
  @RequirePermission('bitacora:ver', 'global')
  @ApiOperation({ summary: 'Consultar accesos e intentos fallidos de inicio de sesión' })
  async loginEvents(@Query() q: LoginEventQueryDto) {
    const where: Prisma.LoginEventWhereInput = {
      userId: q.userId,
      result: q.result as never,
      createdAt: dateRange(q.from, q.to),
      ...(q.q ? { email: { contains: q.q, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.loginEvent.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.loginEvent.count({ where }),
    ]);
    return paginate(rows, total, q);
  }
}
