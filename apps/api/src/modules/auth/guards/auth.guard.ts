import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { APP_ENV, type AppEnv } from '../../../config/env';
import { PrismaService } from '../../../common/prisma/prisma.service';
import type { AppRequest } from '../../../common/http/request-context';
import { BusinessError } from '../../../common/http/errors';
import { AccessService } from '../access.service';
import { ACCESS_COOKIE } from '../cookies';
import { ALLOW_CLIENT_USERS, ALLOW_PASSWORD_CHANGE_PENDING, IS_PUBLIC } from '../decorators';

export interface AccessTokenPayload {
  sub: string;
  sid: string;
  typ: 'access';
}

/**
 * Guard global de autenticación. En cada solicitud valida el JWT de acceso y, además,
 * comprueba en base de datos que la sesión siga vigente y el usuario activo
 * (una revocación o bloqueo surte efecto inmediato).
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = context.switchToHttp().getRequest<AppRequest>();
    const token = this.extractToken(req);
    if (!token) throw new UnauthorizedException('Sesión no iniciada');

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token, {
        secret: this.env.jwtAccessSecret,
        algorithms: ['HS256'],
      });
    } catch {
      throw new UnauthorizedException('Sesión expirada o inválida');
    }
    if (payload.typ !== 'access') throw new UnauthorizedException('Token inválido');

    const session = await this.prisma.session.findUnique({
      where: { id: payload.sid },
      select: {
        userId: true,
        revokedAt: true,
        expiresAt: true,
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            type: true,
            organizationId: true,
            status: true,
            mustChangePassword: true,
          },
        },
      },
    });
    if (
      !session ||
      session.userId !== payload.sub ||
      session.revokedAt ||
      session.expiresAt < new Date()
    )
      throw new UnauthorizedException('La sesión fue cerrada');
    const u = session.user;
    if (u.status !== 'ACTIVO') throw new UnauthorizedException('Usuario no habilitado');

    const access = await this.access.resolve(u.id);
    req.user = {
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      type: u.type,
      organizationId: u.organizationId,
      sessionId: payload.sid,
      roleKeys: access.roleKeys,
      grants: access.grants,
      branchIds: access.branchIds,
      mustChangePassword: u.mustChangePassword,
    };

    if (
      u.type === 'CLIENTE' &&
      !this.reflector.getAllAndOverride<boolean>(ALLOW_CLIENT_USERS, targets)
    )
      throw new ForbiddenException('Recurso no disponible para usuarios del portal de clientes');

    if (
      u.mustChangePassword &&
      !this.reflector.getAllAndOverride<boolean>(ALLOW_PASSWORD_CHANGE_PENDING, targets)
    )
      throw new BusinessError(
        'CAMBIO_CLAVE_REQUERIDO',
        'Debe cambiar su contraseña antes de continuar',
        403,
      );

    return true;
  }

  private extractToken(req: AppRequest): string | undefined {
    const header = req.headers.authorization;
    if (header?.startsWith('Bearer ')) return header.slice(7);
    return req.cookies?.[ACCESS_COOKIE];
  }
}
