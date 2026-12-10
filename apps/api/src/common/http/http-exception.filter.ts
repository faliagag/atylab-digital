import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { Prisma } from '../../generated/prisma/client';
import { AuditService } from '../../modules/audit/audit.service';
import type { AppRequest } from './request-context';

const STATUS_TEXT: Record<number, string> = {
  400: 'SOLICITUD_INVALIDA',
  401: 'NO_AUTENTICADO',
  403: 'ACCESO_DENEGADO',
  404: 'NO_ENCONTRADO',
  409: 'CONFLICTO',
  422: 'REGLA_DE_NEGOCIO',
  429: 'DEMASIADAS_SOLICITUDES',
  500: 'ERROR_INTERNO',
};

/**
 * Formato uniforme de errores:
 * { statusCode, code, message, details?, correlationId, timestamp, path }
 * Los accesos denegados (403) de usuarios autenticados quedan registrados en la bitácora.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('HTTP');

  constructor(private readonly audit: AuditService) {}

  async catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<AppRequest>();
    const res = ctx.getResponse<Response>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = STATUS_TEXT[500];
    let message = 'Error interno del servidor';
    let details: unknown;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse() as
        | string
        | { message?: string | string[]; code?: string; details?: unknown };
      code = STATUS_TEXT[status] ?? 'ERROR';
      if (typeof body === 'string') message = body;
      else {
        if (Array.isArray(body.message)) {
          message = 'Datos inválidos';
          details = body.message;
        } else if (body.message) message = body.message;
        if (body.code) code = body.code;
        if (body.details !== undefined) details = body.details;
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        status = HttpStatus.CONFLICT;
        code = 'REGISTRO_DUPLICADO';
        message = 'Ya existe un registro con esos datos únicos';
        details = exception.meta?.target;
      } else if (exception.code === 'P2025') {
        status = HttpStatus.NOT_FOUND;
        code = STATUS_TEXT[404];
        message = 'Registro no encontrado';
      } else if (exception.code === 'P2003') {
        status = HttpStatus.CONFLICT;
        code = 'REGISTRO_RELACIONADO';
        message = 'El registro está relacionado con otros datos y no puede modificarse así';
      }
    }

    if (status >= 500)
      this.logger.error(`[${req.correlationId}] ${req.method} ${req.url}`, exception as Error);

    if (status === HttpStatus.FORBIDDEN && req.user) {
      await this.audit
        .record({
          userId: req.user.id,
          ip: req.ip,
          module: 'seguridad',
          action: 'acceso_denegado',
          entity: 'endpoint',
          entityId: `${req.method} ${req.route?.path ?? req.path}`.slice(0, 64),
          result: 'DENEGADO',
          reason: message,
          correlationId: req.correlationId,
        })
        .catch((e) => this.logger.error('No se pudo registrar acceso denegado', e));
    }

    res.status(status).json({
      statusCode: status,
      code,
      message,
      ...(details !== undefined ? { details } : {}),
      correlationId: req.correlationId,
      timestamp: new Date().toISOString(),
      path: req.originalUrl,
    });
  }
}
