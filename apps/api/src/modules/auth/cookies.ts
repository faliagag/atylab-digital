import type { CookieOptions, Response } from 'express';
import type { AppEnv } from '../../config/env';
import { randomToken } from '../../common/security/crypto';

export const ACCESS_COOKIE = 'atylab_at';
export const REFRESH_COOKIE = 'atylab_rt';
export const CSRF_COOKIE = 'atylab_csrf';
export const CSRF_HEADER = 'x-csrf-token';
export const REFRESH_PATH = '/api/v1/auth';

function base(env: AppEnv): CookieOptions {
  return { secure: env.cookieSecure, sameSite: 'lax', domain: env.cookieDomain };
}

export function setAuthCookies(
  res: Response,
  env: AppEnv,
  accessToken: string,
  refreshToken: string,
) {
  const refreshMaxAge = env.refreshTokenTtlDays * 86_400_000;
  res.cookie(ACCESS_COOKIE, accessToken, {
    ...base(env),
    httpOnly: true,
    path: '/',
    maxAge: env.accessTokenTtlSeconds * 1000,
  });
  res.cookie(REFRESH_COOKIE, refreshToken, {
    ...base(env),
    httpOnly: true,
    path: REFRESH_PATH,
    maxAge: refreshMaxAge,
  });
  // Cookie CSRF legible por JavaScript (patrón double-submit): el frontend la reenvía en el encabezado.
  res.cookie(CSRF_COOKIE, randomToken(24), {
    ...base(env),
    httpOnly: false,
    path: '/',
    maxAge: refreshMaxAge,
  });
}

export function clearAuthCookies(res: Response, env: AppEnv) {
  res.clearCookie(ACCESS_COOKIE, { ...base(env), path: '/' });
  res.clearCookie(REFRESH_COOKIE, { ...base(env), path: REFRESH_PATH });
  res.clearCookie(CSRF_COOKIE, { ...base(env), path: '/' });
}
