import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AppRequest } from '../../../common/http/request-context';
import { safeEqual } from '../../../common/security/crypto';
import { ACCESS_COOKIE, CSRF_COOKIE, CSRF_HEADER, REFRESH_COOKIE } from '../cookies';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Protección CSRF (double-submit cookie) para solicitudes que modifican estado y que se
 * autentican con cookies. Las solicitudes con Authorization: Bearer no la requieren
 * porque el navegador no adjunta ese encabezado automáticamente.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<AppRequest>();
    if (SAFE_METHODS.has(req.method)) return true;
    if (req.headers.authorization?.startsWith('Bearer ')) return true;
    const usesCookies = !!(req.cookies?.[ACCESS_COOKIE] || req.cookies?.[REFRESH_COOKIE]);
    if (!usesCookies) return true;
    const cookie = req.cookies?.[CSRF_COOKIE];
    const header = req.header(CSRF_HEADER);
    if (!cookie || !header || !safeEqual(cookie, header))
      throw new ForbiddenException('Token CSRF inválido o ausente');
    return true;
  }
}
