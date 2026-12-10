import type { Request } from 'express';
import type { GrantedPermission } from '@atylab/permissions';

/** Usuario autenticado, resuelto en cada solicitud desde la sesión vigente en base de datos. */
export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  type: 'INTERNO' | 'CLIENTE';
  organizationId: string;
  sessionId: string;
  roleKeys: string[];
  grants: GrantedPermission[];
  branchIds: string[];
  mustChangePassword: boolean;
}

export interface AppRequest extends Request {
  user?: AuthUser;
  correlationId: string;
  /** Alcance efectivo del permiso evaluado por el guard RBAC para esta solicitud. */
  permissionScope?: 'propio' | 'sucursal' | 'global';
}

export function clientIp(req: Request): string | undefined {
  return (req.ip ?? req.socket?.remoteAddress)?.slice(0, 64);
}
