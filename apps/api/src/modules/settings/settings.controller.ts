import { BadRequestException, Body, Controller, Get, Param, Put } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsInt, IsObject, Min } from 'class-validator';
import { z } from 'zod';
import { rutSchema } from '@atylab/validation';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ConcurrencyError } from '../../common/http/errors';
import { clientIp, type AppRequest } from '../../common/http/request-context';
import { AuditService } from '../audit/audit.service';
import {
  AllowClientUsers,
  AllowPasswordChangePending,
  Public,
  Req,
  RequirePermission,
} from '../auth/decorators';

const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Color hexadecimal #RRGGBB');

/** Claves de configuración permitidas y su esquema. Toda otra clave se rechaza. */
export const SETTINGS_SCHEMAS = {
  identidad_visual: z.object({
    primary: hex,
    secondary: hex,
    background: hex,
    surface: hex,
    text: hex,
    success: hex,
    warning: hex,
    danger: hex,
  }),
  organizacion: z.object({
    legalName: z.string().min(3).max(200),
    tradeName: z.string().max(200),
    rut: rutSchema.or(z.literal('')),
    address: z.string().max(200),
    commune: z.string().max(80),
    city: z.string().max(80),
    region: z.string().max(80),
    phone: z.string().max(30),
    email: z.string().email().or(z.literal('')),
    website: z.string().max(200),
  }),
  informes: z.object({
    statement: z.string().max(1000),
  }),
  verificacion: z.object({
    mostrarCliente: z.boolean(),
    permitirDescarga: z.boolean(),
  }),
} as const;

/** Claves públicas: necesarias para dibujar la pantalla de inicio de sesión. */
const PUBLIC_KEYS = ['identidad_visual'];

class UpdateSettingDto {
  @ApiProperty() @IsObject() value: Record<string, unknown>;
  @ApiProperty() @IsInt() @Min(1) version: number;
}

@ApiTags('Configuración')
@ApiCookieAuth()
@Controller('settings')
export class SettingsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Public()
  @Get('public')
  @ApiOperation({ summary: 'Configuración pública (identidad visual)' })
  async publicSettings() {
    const rows = await this.prisma.systemSetting.findMany({ where: { key: { in: PUBLIC_KEYS } } });
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  }

  @Get()
  @AllowClientUsers()
  @AllowPasswordChangePending()
  @RequirePermission('configuracion:ver')
  @ApiOperation({ summary: 'Listar parámetros de configuración' })
  list() {
    return this.prisma.systemSetting.findMany({
      orderBy: { key: 'asc' },
      include: { updatedBy: { select: { fullName: true } } },
    });
  }

  @Put(':key')
  @RequirePermission('configuracion:editar', 'global')
  @ApiOperation({ summary: 'Actualizar un parámetro de configuración (validado por esquema)' })
  async update(@Param('key') key: string, @Body() dto: UpdateSettingDto, @Req() req: AppRequest) {
    const schema = SETTINGS_SCHEMAS[key as keyof typeof SETTINGS_SCHEMAS];
    if (!schema) throw new BadRequestException('Parámetro de configuración desconocido');
    const parsed = schema.safeParse(dto.value);
    if (!parsed.success)
      throw new BadRequestException(
        parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
      );
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.systemSetting.findUnique({ where: { key } });
      if (before) {
        const r = await tx.systemSetting.updateMany({
          where: { key, version: dto.version },
          data: {
            value: parsed.data as Prisma.InputJsonValue,
            version: { increment: 1 },
            updatedById: req.user!.id,
          },
        });
        if (r.count !== 1) throw new ConcurrencyError();
      } else {
        await tx.systemSetting.create({
          data: { key, value: parsed.data as Prisma.InputJsonValue, updatedById: req.user!.id },
        });
      }
      const after = await tx.systemSetting.findUniqueOrThrow({ where: { key } });
      await this.audit.record(
        {
          userId: req.user!.id,
          ip: clientIp(req),
          module: 'configuracion',
          action: 'editar_parametro',
          entity: 'SystemSetting',
          entityId: key,
          before: before?.value,
          after: after.value,
          correlationId: req.correlationId,
        },
        tx,
      );
      return after;
    });
  }
}
