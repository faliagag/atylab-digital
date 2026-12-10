import { Controller, Get } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { hasPermission } from '@atylab/permissions';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthUser } from '../../common/http/request-context';
import { CurrentUser, RequirePermission } from '../auth/decorators';

/**
 * Indicadores de la Fase 1 (seguridad y uso de la plataforma), calculados con consultas reales.
 * Los indicadores comerciales, operacionales y de calidad se agregan a medida que sus módulos existan.
 */
@ApiTags('Dashboard')
@ApiCookieAuth()
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('summary')
  @RequirePermission('inicio:ver')
  @ApiOperation({ summary: 'Indicadores disponibles para el usuario' })
  async summary(@CurrentUser() user: AuthUser) {
    const since24h = new Date(Date.now() - 86_400_000);
    const since14d = new Date(Date.now() - 14 * 86_400_000);
    const canSeeSecurity = hasPermission(user.grants, 'usuarios:ver', 'global');
    const canSeeAudit = hasPermission(user.grants, 'bitacora:ver', 'global');

    const mySessions = await this.prisma.session.count({
      where: { userId: user.id, revokedAt: null, expiresAt: { gt: new Date() } },
    });
    const result: Record<string, unknown> = { mySessions, generatedAt: new Date().toISOString() };

    if (canSeeSecurity) {
      const [byStatus, activeSessions, mfaUsers, failed24h, success24h] = await Promise.all([
        this.prisma.user.groupBy({ by: ['status'], _count: { _all: true } }),
        this.prisma.session.count({ where: { revokedAt: null, expiresAt: { gt: new Date() } } }),
        this.prisma.user.count({ where: { mfaEnabled: true, status: 'ACTIVO' } }),
        this.prisma.loginEvent.count({
          where: {
            createdAt: { gte: since24h },
            result: {
              in: [
                'CREDENCIALES_INVALIDAS',
                'MFA_FALLIDO',
                'BLOQUEO_TEMPORAL',
                'USUARIO_BLOQUEADO',
                'USUARIO_INACTIVO',
              ],
            },
          },
        }),
        this.prisma.loginEvent.count({ where: { createdAt: { gte: since24h }, result: 'EXITO' } }),
      ]);
      const counts = Object.fromEntries(byStatus.map((s) => [s.status, s._count._all]));
      result.users = {
        active: counts.ACTIVO ?? 0,
        inactive: counts.INACTIVO ?? 0,
        blocked: counts.BLOQUEADO ?? 0,
        withMfa: mfaUsers,
      };
      result.security = {
        activeSessions,
        failedLogins24h: failed24h,
        successfulLogins24h: success24h,
      };
      // Serie diaria de accesos (14 días) en hora de Chile.
      result.loginSeries = await this.prisma.$queryRaw<
        { day: string; exitosos: number; fallidos: number }[]
      >`
        SELECT to_char(date_trunc('day', created_at AT TIME ZONE 'America/Santiago'), 'YYYY-MM-DD') AS day,
               COUNT(*) FILTER (WHERE result = 'EXITO')::int AS exitosos,
               COUNT(*) FILTER (WHERE result IN ('CREDENCIALES_INVALIDAS','MFA_FALLIDO','BLOQUEO_TEMPORAL','USUARIO_BLOQUEADO','USUARIO_INACTIVO'))::int AS fallidos
        FROM login_events WHERE created_at >= ${since14d}
        GROUP BY 1 ORDER BY 1`;
    }
    if (canSeeAudit) {
      result.audit = {
        events24h: await this.prisma.auditLog.count({ where: { occurredAt: { gte: since24h } } }),
        denied24h: await this.prisma.auditLog.count({
          where: { occurredAt: { gte: since24h }, result: 'DENEGADO' },
        }),
      };
    }
    return result;
  }
}
