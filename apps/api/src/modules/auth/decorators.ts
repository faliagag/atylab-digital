import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { PermissionCode, Scope } from '@atylab/permissions';
import type { AppRequest, AuthUser } from '../../common/http/request-context';

export const IS_PUBLIC = 'atylab:isPublic';
export const REQUIRED_PERMISSION = 'atylab:permission';
export const ALLOW_CLIENT_USERS = 'atylab:allowClient';
export const ALLOW_PASSWORD_CHANGE_PENDING = 'atylab:allowPwdPending';

/** Endpoint accesible sin autenticación (p. ej. login, verificación pública). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Exige un permiso (módulo:acción) con un alcance mínimo. Se valida siempre en backend. */
export const RequirePermission = (code: PermissionCode, minimumScope: Scope = 'propio') =>
  SetMetadata(REQUIRED_PERMISSION, { code, minimumScope });

/**
 * Por defecto los usuarios de tipo CLIENTE no pueden acceder a ningún endpoint interno.
 * Sólo los endpoints del portal marcados con este decorador los admiten.
 */
export const AllowClientUsers = () => SetMetadata(ALLOW_CLIENT_USERS, true);

/** Permite el acceso aunque el usuario deba cambiar su contraseña (perfil, cambio de clave, logout). */
export const AllowPasswordChangePending = () => SetMetadata(ALLOW_PASSWORD_CHANGE_PENDING, true);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest<AppRequest>().user!;
});

export const Req = createParamDecorator((_: unknown, ctx: ExecutionContext): AppRequest => {
  return ctx.switchToHttp().getRequest<AppRequest>();
});
