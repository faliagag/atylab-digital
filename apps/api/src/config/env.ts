/**
 * Lectura y validación centralizada de variables de entorno.
 * La aplicación se niega a iniciar si falta un secreto o si en producción
 * se detectan valores inseguros.
 */
export interface AppEnv {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  databaseUrl: string;
  redisUrl?: string;
  jwtAccessSecret: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
  mfaEncryptionKey: Buffer;
  webOrigins: string[];
  cookieSecure: boolean;
  cookieDomain?: string;
  maxFailedLogins: number;
  lockoutMinutes: number;
  trustProxy: boolean;
  /** URL pública del sitio (portal de verificación y QR de los informes). */
  publicBaseUrl: string;
}

/** Fragmentos típicos de valores de ejemplo que nunca deben llegar a producción. */
const WEAK_SECRET = /changeme|cambiar|secret|password|dev_|ejemplo|example|test/i;

function required(name: string): string {
  const value = process.env[name];
  if (!value || value.trim() === '') throw new Error(`Variable de entorno requerida: ${name}`);
  return value;
}

export function loadEnv(): AppEnv {
  const nodeEnv = (process.env.NODE_ENV ?? 'development') as AppEnv['nodeEnv'];
  const jwtAccessSecret = required('JWT_ACCESS_SECRET');
  const mfaKey = Buffer.from(required('MFA_ENCRYPTION_KEY'), 'base64');
  if (mfaKey.length !== 32) throw new Error('MFA_ENCRYPTION_KEY debe ser 32 bytes en base64');
  const cookieSecure = (process.env.COOKIE_SECURE ?? 'true') !== 'false';

  if (nodeEnv === 'production') {
    if (jwtAccessSecret.length < 48)
      throw new Error('JWT_ACCESS_SECRET demasiado corto para producción');
    if (!cookieSecure) throw new Error('COOKIE_SECURE debe ser true en producción');
    if (/dev_|changeme|cambiar/i.test(process.env.DATABASE_URL ?? ''))
      throw new Error('Credenciales de base de datos por defecto detectadas en producción');
    if (WEAK_SECRET.test(jwtAccessSecret) || new Set(jwtAccessSecret).size < 10)
      throw new Error('JWT_ACCESS_SECRET parece un valor de ejemplo o de baja entropía');
    if (mfaKey.every((b) => b === mfaKey[0]))
      throw new Error('MFA_ENCRYPTION_KEY de baja entropía en producción');
    if (process.env.REDIS_URL && WEAK_SECRET.test(process.env.REDIS_URL))
      throw new Error('Credenciales de Redis por defecto detectadas en producción');
  }

  const webOrigins = (process.env.WEB_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (nodeEnv === 'production') {
    if (webOrigins.length === 0) throw new Error('WEB_ORIGINS es obligatorio en producción');
    const inseguro = webOrigins.find((o) => !o.startsWith('https://'));
    if (inseguro) throw new Error(`WEB_ORIGINS debe usar https en producción: ${inseguro}`);
  }
  return {
    nodeEnv,
    port: Number(process.env.PORT ?? 4000),
    databaseUrl: required('DATABASE_URL'),
    redisUrl: process.env.REDIS_URL,
    jwtAccessSecret,
    accessTokenTtlSeconds: Number(process.env.ACCESS_TOKEN_TTL_SECONDS ?? 900),
    refreshTokenTtlDays: Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? 7),
    mfaEncryptionKey: mfaKey,
    webOrigins,
    cookieSecure,
    cookieDomain: process.env.COOKIE_DOMAIN || undefined,
    maxFailedLogins: Number(process.env.MAX_FAILED_LOGINS ?? 5),
    lockoutMinutes: Number(process.env.LOCKOUT_MINUTES ?? 15),
    trustProxy: process.env.TRUST_PROXY === 'true',
    publicBaseUrl: (process.env.PUBLIC_BASE_URL || webOrigins[0] || '').replace(/\/+$/, ''),
  };
}

export const APP_ENV = Symbol('APP_ENV');
