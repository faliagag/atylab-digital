import type { Scope } from '@atylab/permissions';
import { clientIp, type AppRequest, type AuthUser } from './request-context';

/** Contexto de una acción de negocio: quién la ejecuta, con qué alcance y para la bitácora. */
export interface ActionContext {
  actor: AuthUser;
  scope: Scope;
  ip?: string;
  correlationId?: string;
}

export function actionContext(req: AppRequest): ActionContext {
  return {
    actor: req.user!,
    scope: req.permissionScope ?? 'propio',
    ip: clientIp(req),
    correlationId: req.correlationId,
  };
}

/** Datos de bitácora a partir del contexto. */
export function auditBase(ctx: ActionContext) {
  return { userId: ctx.actor.id, ip: ctx.ip, correlationId: ctx.correlationId };
}
