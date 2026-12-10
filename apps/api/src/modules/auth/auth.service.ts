import { HttpStatus, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as QRCode from 'qrcode';
import { randomBytes } from 'node:crypto';
import { APP_ENV, type AppEnv } from '../../config/env';
import { PrismaService } from '../../common/prisma/prisma.service';
import { BusinessError } from '../../common/http/errors';
import { decrypt, encrypt, sha256Hex } from '../../common/security/crypto';
import { generateTotpSecret, otpauthUri, verifyTotp } from '../../common/security/totp';
import type { LoginResult } from '../../generated/prisma/client';
import { AuditService } from '../audit/audit.service';
import { AccessService } from './access.service';
import { PasswordService } from './password.service';
import { SessionService } from './session.service';

export interface ClientMeta {
  ip?: string;
  userAgent?: string;
  correlationId?: string;
}

export type LoginOutcome =
  | { kind: 'session'; userId: string; accessToken: string; refreshToken: string }
  | { kind: 'mfa'; mfaToken: string };

const INVALID = 'Correo o contraseña incorrectos';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  private logEvent(email: string, result: LoginResult, meta: ClientMeta, userId?: string) {
    return this.prisma.loginEvent.create({
      data: {
        email: email.slice(0, 254),
        result,
        userId,
        ip: meta.ip?.slice(0, 64),
        userAgent: meta.userAgent?.slice(0, 500),
      },
    });
  }

  private async registerFailure(
    userId: string,
    email: string,
    meta: ClientMeta,
    result: LoginResult,
  ) {
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { failedLoginCount: { increment: 1 } },
      select: { failedLoginCount: true },
    });
    await this.logEvent(email, result, meta, userId);
    if (user.failedLoginCount >= this.env.maxFailedLogins) {
      const until = new Date(Date.now() + this.env.lockoutMinutes * 60_000);
      await this.prisma.user.update({
        where: { id: userId },
        data: { lockedUntil: until, failedLoginCount: 0 },
      });
      await this.audit.record({
        userId,
        ip: meta.ip,
        module: 'seguridad',
        action: 'bloqueo_temporal',
        entity: 'User',
        entityId: userId,
        reason: `${this.env.maxFailedLogins} intentos fallidos consecutivos; bloqueo hasta ${until.toISOString()}`,
        correlationId: meta.correlationId,
      });
    }
  }

  async login(emailInput: string, password: string, meta: ClientMeta): Promise<LoginOutcome> {
    const email = emailInput.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) {
      await this.passwords.verify(null, password);
      await this.logEvent(email, 'CREDENCIALES_INVALIDAS', meta);
      throw new UnauthorizedException(INVALID);
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      await this.logEvent(email, 'BLOQUEO_TEMPORAL', meta, user.id);
      const minutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000);
      throw new BusinessError(
        'BLOQUEO_TEMPORAL',
        `Cuenta bloqueada temporalmente por intentos fallidos. Intente en ${minutes} min.`,
        HttpStatus.UNAUTHORIZED,
      );
    }
    if (!(await this.passwords.verify(user.passwordHash, password))) {
      await this.registerFailure(user.id, email, meta, 'CREDENCIALES_INVALIDAS');
      throw new UnauthorizedException(INVALID);
    }
    if (user.status === 'INACTIVO') {
      await this.logEvent(email, 'USUARIO_INACTIVO', meta, user.id);
      throw new BusinessError(
        'USUARIO_INACTIVO',
        'La cuenta está desactivada. Contacte al administrador.',
        HttpStatus.UNAUTHORIZED,
      );
    }
    if (user.status === 'BLOQUEADO') {
      await this.logEvent(email, 'USUARIO_BLOQUEADO', meta, user.id);
      throw new BusinessError(
        'USUARIO_BLOQUEADO',
        'La cuenta está bloqueada. Contacte al administrador.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const data: { failedLoginCount: number; lockedUntil: null; passwordHash?: string } = {
      failedLoginCount: 0,
      lockedUntil: null,
    };
    if (this.passwords.needsRehash(user.passwordHash))
      data.passwordHash = await this.passwords.hash(password);
    await this.prisma.user.update({ where: { id: user.id }, data });

    if (user.mfaEnabled) {
      await this.logEvent(email, 'MFA_REQUERIDO', meta, user.id);
      const mfaToken = await this.jwt.signAsync(
        { sub: user.id, typ: 'mfa' },
        { secret: this.env.jwtAccessSecret, expiresIn: 300 },
      );
      return { kind: 'mfa', mfaToken };
    }
    return this.startSession(user.id, email, meta, false);
  }

  async completeMfa(mfaToken: string, code: string, meta: ClientMeta): Promise<LoginOutcome> {
    let payload: { sub: string; typ: string };
    try {
      payload = await this.jwt.verifyAsync(mfaToken, {
        secret: this.env.jwtAccessSecret,
        algorithms: ['HS256'],
      });
    } catch {
      throw new UnauthorizedException('La verificación expiró. Inicie sesión nuevamente.');
    }
    if (payload.typ !== 'mfa') throw new UnauthorizedException('Token inválido');
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user || user.status !== 'ACTIVO' || !user.mfaEnabled || !user.mfaSecretEnc)
      throw new UnauthorizedException('Usuario no habilitado');
    if (user.lockedUntil && user.lockedUntil > new Date())
      throw new BusinessError(
        'BLOQUEO_TEMPORAL',
        'Cuenta bloqueada temporalmente por intentos fallidos.',
        HttpStatus.UNAUTHORIZED,
      );

    let valid = false;
    if (/^\d{6}$/.test(code)) {
      valid = verifyTotp(decrypt(user.mfaSecretEnc, this.env.mfaEncryptionKey), code);
    } else {
      const rc = await this.prisma.mfaRecoveryCode.findFirst({
        where: { userId: user.id, codeHash: sha256Hex(code), usedAt: null },
      });
      if (rc) {
        const used = await this.prisma.mfaRecoveryCode.updateMany({
          where: { id: rc.id, usedAt: null },
          data: { usedAt: new Date() },
        });
        valid = used.count === 1;
        if (valid)
          await this.audit.record({
            userId: user.id,
            ip: meta.ip,
            module: 'seguridad',
            action: 'mfa_codigo_recuperacion_usado',
            entity: 'User',
            entityId: user.id,
            correlationId: meta.correlationId,
          });
      }
    }
    if (!valid) {
      await this.registerFailure(user.id, user.email, meta, 'MFA_FALLIDO');
      throw new UnauthorizedException('Código de verificación incorrecto');
    }
    await this.prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: 0 } });
    return this.startSession(user.id, user.email, meta, true);
  }

  private async startSession(
    userId: string,
    email: string,
    meta: ClientMeta,
    mfaVerified: boolean,
  ): Promise<LoginOutcome> {
    const { session, refreshToken } = await this.sessions.create(userId, { ...meta, mfaVerified });
    await this.prisma.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
    await this.logEvent(email, 'EXITO', meta, userId);
    return {
      kind: 'session',
      userId,
      accessToken: await this.signAccess(userId, session.id),
      refreshToken,
    };
  }

  signAccess(userId: string, sessionId: string) {
    return this.jwt.signAsync(
      { sub: userId, sid: sessionId, typ: 'access' },
      { secret: this.env.jwtAccessSecret, expiresIn: this.env.accessTokenTtlSeconds },
    );
  }

  async refresh(refreshToken: string, meta: ClientMeta) {
    const r = await this.sessions.rotate(refreshToken);
    if (!r.ok) {
      if (r.reason === 'REUTILIZADO' && r.userId) {
        const u = await this.prisma.user.findUnique({
          where: { id: r.userId },
          select: { email: true },
        });
        await this.logEvent(u?.email ?? '-', 'REUTILIZACION_TOKEN', meta, r.userId);
        await this.audit.record({
          userId: r.userId,
          ip: meta.ip,
          module: 'seguridad',
          action: 'reutilizacion_refresh_token',
          entity: 'Session',
          reason: 'Sesión revocada por posible robo de token',
          result: 'DENEGADO',
          correlationId: meta.correlationId,
        });
      }
      throw new UnauthorizedException('La sesión expiró. Inicie sesión nuevamente.');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: r.userId },
      select: { status: true },
    });
    if (user?.status !== 'ACTIVO') {
      await this.sessions.revoke(r.sessionId, 'Usuario no habilitado');
      throw new UnauthorizedException('Usuario no habilitado');
    }
    return {
      accessToken: await this.signAccess(r.userId, r.sessionId),
      refreshToken: r.refreshToken,
    };
  }

  async logout(userId: string, sessionId: string, email: string, meta: ClientMeta) {
    await this.sessions.revoke(sessionId, 'Cierre de sesión');
    await this.logEvent(email, 'CIERRE_SESION', meta, userId);
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        rut: true,
        phone: true,
        position: true,
        type: true,
        organizationId: true,
        organization: { select: { legalName: true, tradeName: true } },
        mfaEnabled: true,
        mustChangePassword: true,
        lastLoginAt: true,
        branches: { select: { branch: { select: { id: true, code: true, name: true } } } },
      },
    });
    const access = await this.access.resolve(userId);
    return {
      ...user,
      branches: user.branches.map((b) => b.branch),
      roles: access.roles,
      permissions: access.grants,
    };
  }

  async changePassword(
    userId: string,
    current: string,
    next: string,
    sessionId: string,
    meta: ClientMeta,
  ) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await this.passwords.verify(user.passwordHash, current)))
      throw new BusinessError(
        'CLAVE_ACTUAL_INCORRECTA',
        'La contraseña actual es incorrecta',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    if (current === next)
      throw new BusinessError(
        'CLAVE_REPETIDA',
        'La nueva contraseña debe ser distinta a la actual',
      );
    this.passwords.assertPolicy(next, { email: user.email });
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          passwordHash: await this.passwords.hash(next),
          passwordChangedAt: new Date(),
          mustChangePassword: false,
          version: { increment: 1 },
        },
      });
      await this.audit.record(
        {
          userId,
          ip: meta.ip,
          module: 'seguridad',
          action: 'cambio_clave',
          entity: 'User',
          entityId: userId,
          correlationId: meta.correlationId,
        },
        tx,
      );
    });
    // Cierra las demás sesiones abiertas del usuario.
    await this.sessions.revokeAllForUser(userId, 'Cambio de contraseña', sessionId);
  }

  // ---------------------------------------------------------------- MFA (TOTP)

  async beginMfaSetup(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.mfaEnabled)
      throw new BusinessError('MFA_YA_ACTIVO', 'La autenticación de dos factores ya está activa');
    const secret = generateTotpSecret();
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaPendingSecretEnc: encrypt(secret, this.env.mfaEncryptionKey) },
    });
    const uri = otpauthUri(secret, user.email);
    return {
      secret,
      otpauthUri: uri,
      qrDataUrl: await QRCode.toDataURL(uri, { margin: 1, width: 220 }),
    };
  }

  async enableMfa(userId: string, code: string, meta: ClientMeta) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.mfaPendingSecretEnc)
      throw new BusinessError('MFA_SIN_CONFIGURAR', 'Primero inicie la configuración de MFA');
    const secret = decrypt(user.mfaPendingSecretEnc, this.env.mfaEncryptionKey);
    if (!verifyTotp(secret, code))
      throw new BusinessError(
        'MFA_CODIGO_INVALIDO',
        'Código incorrecto. Verifique la hora de su teléfono.',
      );
    const recoveryCodes = Array.from({ length: 10 }, () => {
      const raw = randomBytes(5).toString('hex').toUpperCase().slice(0, 8);
      return `${raw.slice(0, 4)}-${raw.slice(4)}`;
    });
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          mfaEnabled: true,
          mfaSecretEnc: user.mfaPendingSecretEnc,
          mfaPendingSecretEnc: null,
          version: { increment: 1 },
        },
      });
      await tx.mfaRecoveryCode.deleteMany({ where: { userId } });
      await tx.mfaRecoveryCode.createMany({
        data: recoveryCodes.map((c) => ({ userId, codeHash: sha256Hex(c) })),
      });
      await this.audit.record(
        {
          userId,
          ip: meta.ip,
          module: 'seguridad',
          action: 'mfa_activado',
          entity: 'User',
          entityId: userId,
          correlationId: meta.correlationId,
        },
        tx,
      );
    });
    return { recoveryCodes };
  }

  async disableMfa(userId: string, password: string, code: string, meta: ClientMeta) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.mfaEnabled || !user.mfaSecretEnc)
      throw new BusinessError('MFA_INACTIVO', 'La autenticación de dos factores no está activa');
    if (!(await this.passwords.verify(user.passwordHash, password)))
      throw new BusinessError('CLAVE_ACTUAL_INCORRECTA', 'La contraseña es incorrecta');
    if (!verifyTotp(decrypt(user.mfaSecretEnc, this.env.mfaEncryptionKey), code))
      throw new BusinessError('MFA_CODIGO_INVALIDO', 'Código incorrecto');
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { mfaEnabled: false, mfaSecretEnc: null, version: { increment: 1 } },
      });
      await tx.mfaRecoveryCode.deleteMany({ where: { userId } });
      await this.audit.record(
        {
          userId,
          ip: meta.ip,
          module: 'seguridad',
          action: 'mfa_desactivado',
          entity: 'User',
          entityId: userId,
          correlationId: meta.correlationId,
        },
        tx,
      );
    });
  }
}
