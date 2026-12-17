import { afterEach, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { loadEnv } from './env';

const ORIGINAL = { ...process.env };

function prod(overrides: Record<string, string | undefined> = {}) {
  process.env = {
    ...ORIGINAL,
    NODE_ENV: 'production',
    DATABASE_URL: `postgresql://atylab_app:${randomBytes(24).toString('hex')}@postgres:5432/atylab`,
    REDIS_URL: `redis://:${randomBytes(24).toString('hex')}@redis:6379`,
    JWT_ACCESS_SECRET: randomBytes(48).toString('hex'),
    MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    COOKIE_SECURE: 'true',
    WEB_ORIGINS: 'https://atylab.example.cl',
    ...overrides,
  };
  for (const [k, v] of Object.entries(overrides)) if (v === undefined) delete process.env[k];
  return loadEnv;
}

describe('loadEnv en producción', () => {
  afterEach(() => {
    process.env = { ...ORIGINAL };
  });

  it('acepta una configuración con secretos aleatorios y https', () => {
    expect(prod()().nodeEnv).toBe('production');
  });

  it('rechaza un JWT_ACCESS_SECRET de ejemplo', () => {
    expect(prod({ JWT_ACCESS_SECRET: 'changeme'.repeat(8) })).toThrow(/ejemplo|entropía/);
  });

  it('rechaza un JWT_ACCESS_SECRET de baja entropía', () => {
    expect(prod({ JWT_ACCESS_SECRET: 'ab'.repeat(30) })).toThrow(/entropía/);
  });

  it('rechaza una MFA_ENCRYPTION_KEY de ceros', () => {
    expect(prod({ MFA_ENCRYPTION_KEY: Buffer.alloc(32).toString('base64') })).toThrow(/MFA/);
  });

  it('rechaza credenciales de Redis por defecto', () => {
    expect(prod({ REDIS_URL: 'redis://:changeme@redis:6379' })).toThrow(/Redis/);
  });

  it('exige WEB_ORIGINS con https', () => {
    expect(prod({ WEB_ORIGINS: undefined })).toThrow(/WEB_ORIGINS/);
    expect(prod({ WEB_ORIGINS: 'http://atylab.example.cl' })).toThrow(/https/);
  });

  it('exige cookies seguras', () => {
    expect(prod({ COOKIE_SECURE: 'false' })).toThrow(/COOKIE_SECURE/);
  });
});
