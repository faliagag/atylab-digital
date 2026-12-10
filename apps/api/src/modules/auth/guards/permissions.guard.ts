import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { effectiveScope, SCOPE_RANK, type PermissionCode, type Scope } from '@atylab/permissions';
import type { AppRequest } from '../../../common/http/request-context';
import { IS_PUBLIC, REQUIRED_PERMISSION } from '../decorators';

/**
 * Guard RBAC global. Evalúa módulo:acción y alcance mínimo, y deja en la solicitud el alcance
 * efectivo para que los servicios filtren los datos (propio / sucursal / global).
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;
    const required = this.reflector.getAllAndOverride<{
      code: PermissionCode;
      minimumScope: Scope;
    }>(REQUIRED_PERMISSION, targets);
    if (!required) return true; // endpoint para cualquier usuario autenticado (perfil propio, logout, etc.)
    const req = context.switchToHttp().getRequest<AppRequest>();
    const scope = req.user ? effectiveScope(req.user.grants, required.code) : null;
    if (!scope || SCOPE_RANK[scope] < SCOPE_RANK[required.minimumScope])
      throw new ForbiddenException(`No tiene permiso para esta acción (${required.code})`);
    req.permissionScope = scope;
    return true;
  }
}
