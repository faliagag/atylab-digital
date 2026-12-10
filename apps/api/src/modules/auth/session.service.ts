import { Inject, Injectable } from '@nestjs/common';
import { APP_ENV, type AppEnv } from '../../config/env';
import { PrismaService } from '../../common/prisma/prisma.service';
import { randomToken, safeEqual, sha256Hex } from '../../common/security/crypto';

export type RefreshOutcome =
  | { ok: true; sessionId: string; userId: string; refreshToken: string }
  | { ok: false; reason: 'INVALIDO' | 'EXPIRADO' | 'REUTILIZADO'; userId?: string };

/**
 * Sesiones con refresh token opaco y rotativo: "<sessionId>.<secreto>".
 * Sólo se guarda el SHA-256 del secreto. Si se presenta un token ya rotado (reutilización),
 * se revoca la sesión completa por posible robo de credenciales.
 */
@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  async create(userId: string, meta: { ip?: string; userAgent?: string; mfaVerified: boolean }) {
    const secret = randomToken();
    const session = await this.prisma.session.create({
      data: {
        userId,
        refreshTokenHash: sha256Hex(secret),
        ip: meta.ip?.slice(0, 64),
        userAgent: meta.userAgent?.slice(0, 500),
        mfaVerified: meta.mfaVerified,
        expiresAt: new Date(Date.now() + this.env.refreshTokenTtlDays * 86_400_000),
      },
    });
    return { session, refreshToken: `${session.id}.${secret}` };
  }

  async rotate(token: string): Promise<RefreshOutcome> {
    const [sessionId, secret] = token.split('.');
    if (!sessionId || !secret || !/^[0-9a-f-]{36}$/.test(sessionId))
      return { ok: false, reason: 'INVALIDO' };
    const session = await this.prisma.session.findUnique({ where: { id: sessionId } });
    if (!session || session.revokedAt)
      return { ok: false, reason: 'INVALIDO', userId: session?.userId };
    if (session.expiresAt < new Date())
      return { ok: false, reason: 'EXPIRADO', userId: session.userId };
    if (!safeEqual(session.refreshTokenHash, sha256Hex(secret))) {
      await this.revoke(session.id, 'Reutilización de refresh token detectada');
      return { ok: false, reason: 'REUTILIZADO', userId: session.userId };
    }
    const next = randomToken();
    // Actualización condicional: evita que dos rotaciones simultáneas acepten el mismo token.
    const updated = await this.prisma.session.updateMany({
      where: { id: session.id, refreshTokenHash: session.refreshTokenHash, revokedAt: null },
      data: { refreshTokenHash: sha256Hex(next), lastUsedAt: new Date() },
    });
    if (updated.count !== 1) return { ok: false, reason: 'REUTILIZADO', userId: session.userId };
    return {
      ok: true,
      sessionId: session.id,
      userId: session.userId,
      refreshToken: `${session.id}.${next}`,
    };
  }

  async isActive(sessionId: string, userId: string): Promise<boolean> {
    const s = await this.prisma.session.findUnique({
      where: { id: sessionId },
      select: { userId: true, revokedAt: true, expiresAt: true },
    });
    return !!s && s.userId === userId && !s.revokedAt && s.expiresAt > new Date();
  }

  async touch(sessionId: string) {
    await this.prisma.session
      .update({ where: { id: sessionId }, data: { lastUsedAt: new Date() } })
      .catch(() => undefined);
  }

  revoke(sessionId: string, reason: string) {
    return this.prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }

  revokeAllForUser(userId: string, reason: string, exceptSessionId?: string) {
    return this.prisma.session.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
      },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }

  listActive(userId: string) {
    return this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastUsedAt: 'desc' },
      select: {
        id: true,
        ip: true,
        userAgent: true,
        createdAt: true,
        lastUsedAt: true,
        expiresAt: true,
        mfaVerified: true,
      },
    });
  }
}
