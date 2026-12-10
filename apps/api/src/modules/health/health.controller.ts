import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import Redis from 'ioredis';
import { APP_ENV, type AppEnv } from '../../config/env';
import { PrismaService } from '../../common/prisma/prisma.service';
import { Public } from '../auth/decorators';

@ApiTags('Salud')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  @Public()
  @SkipThrottle()
  @Get()
  @ApiOperation({ summary: 'Estado de la API y sus dependencias (para healthchecks)' })
  async check() {
    const checks: Record<string, 'ok' | 'error' | 'no_configurado'> = {
      database: 'error',
      redis: 'no_configurado',
    };
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      checks.database = 'ok';
    } catch {
      /* se informa como error */
    }
    if (this.env.redisUrl) {
      const redis = new Redis(this.env.redisUrl, {
        lazyConnect: true,
        connectTimeout: 2000,
        maxRetriesPerRequest: 0,
      });
      try {
        await redis.connect();
        checks.redis = (await redis.ping()) === 'PONG' ? 'ok' : 'error';
      } catch {
        checks.redis = 'error';
      } finally {
        redis.disconnect();
      }
    }
    const healthy = checks.database === 'ok' && checks.redis !== 'error';
    const body = { status: healthy ? 'ok' : 'degradado', checks, time: new Date().toISOString() };
    if (!healthy) throw new ServiceUnavailableException(body);
    return body;
  }
}
