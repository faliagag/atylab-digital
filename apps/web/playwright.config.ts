import { defineConfig } from '@playwright/test';

/**
 * Pruebas E2E del frontend administrativo. Requieren la API y la web levantadas
 * (pnpm dev) y una base con la semilla de demostración. Usan Chrome del sistema si existe.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  fullyParallel: false,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    locale: 'es-CL',
    timezoneId: 'America/Santiago',
    screenshot: 'only-on-failure',
    ...(process.env.E2E_CHROME_PATH
      ? { launchOptions: { executablePath: process.env.E2E_CHROME_PATH } }
      : {}),
  },
});
