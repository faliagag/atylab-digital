import { expect, test } from '@playwright/test';

/** Fase 9: reportes e indicadores sobre el contenido demo. */
const DEMO_PASSWORD = process.env.E2E_DEMO_PASSWORD ?? 'Demo#Atylab2026';
const shots = process.env.E2E_SCREENSHOTS;

test('gerencia: indicadores por área, tabla de datos y exportación CSV', async ({ browser }) => {
  test.setTimeout(180_000);
  const ctx = await browser.newContext({ acceptDownloads: true });
  const page = await ctx.newPage();
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill('gerencia@demo.atylab.local');
  await page.getByLabel('Contraseña').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByRole('heading', { name: /Bienvenido/ })).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Menú principal' })
    .getByRole('link', { name: 'Reportes' })
    .click();
  await expect(page.getByRole('heading', { name: 'Reportes e indicadores' })).toBeVisible();
  await expect(page.getByText('Muestras recibidas').first()).toBeVisible();
  await expect(page.getByText('Producción mensual')).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/80-reportes-operacion.png`, fullPage: true });

  await page.getByRole('button', { name: 'Ver tabla' }).first().click();
  await expect(page.getByRole('columnheader', { name: 'Mes', exact: true })).toBeVisible();

  await page.getByRole('tab', { name: 'Finanzas' }).click();
  await expect(page.getByText('Facturado y recaudado por mes')).toBeVisible();
  await expect(page.getByText('Antigüedad de la deuda')).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/81-reportes-finanzas.png`, fullPage: true });
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar CSV' }).click();
  expect((await dl).suggestedFilename()).toMatch(
    /^atylab-finanzas-\d{4}-\d{2}-\d{2}-a-\d{4}-\d{2}-\d{2}\.csv$/,
  );

  await page.getByRole('tab', { name: 'Comercial' }).click();
  await expect(page.getByText('Tasa de aprobación')).toBeVisible();
  await page.getByRole('tab', { name: 'Calidad' }).click();
  await expect(page.getByText('No conformidades por origen')).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/82-reportes-calidad.png`, fullPage: true });
});
