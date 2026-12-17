import { expect, test, type Browser } from '@playwright/test';

/**
 * Fase 8: portal de clientes. Requiere el contenido demo (cliente ficticio con orden, informe
 * emitido, cotización enviada y una solicitud). El aislamiento entre clientes se cubre en las
 * pruebas de integración de la API.
 */
const DEMO_PASSWORD = process.env.E2E_DEMO_PASSWORD ?? 'Demo#Atylab2026';
const shots = process.env.E2E_SCREENSHOTS;

async function login(browser: Browser, email: string, landing: RegExp) {
  const ctx = await browser.newContext({ acceptDownloads: true });
  const page = await ctx.newPage();
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByRole('heading', { name: landing })).toBeVisible();
  return page;
}

test.describe('Fase 8 — portal de clientes', () => {
  test.setTimeout(180_000);

  test('cliente: resumen, informe, cotización y solicitud', async ({ browser }) => {
    const c = await login(browser, 'cliente@demo.atylab.local', /Cordillera \(demo\)/);
    await expect(c).toHaveURL(/\/portal$/);
    await expect(c.getByText('Últimos informes emitidos')).toBeVisible();
    if (shots) await c.screenshot({ path: `${shots}/70-portal.png`, fullPage: true });

    // El cliente no entra a la aplicación interna
    await c.goto('/inicio');
    await expect(c).toHaveURL(/\/portal$/);

    const nav = c.getByRole('navigation', { name: 'Menú del portal' });
    await nav.getByRole('link', { name: 'Informes' }).click();
    await expect(c.getByRole('heading', { name: 'Informes de ensayo' })).toBeVisible();
    const dl = c.waitForEvent('download');
    await c.getByRole('button', { name: 'PDF' }).first().click();
    expect((await dl).suggestedFilename()).toMatch(/^ATY-INF-.*\.pdf$/);

    await nav.getByRole('link', { name: 'Órdenes de trabajo' }).click();
    await expect(c.getByRole('heading', { name: 'Órdenes de trabajo' })).toBeVisible();
    await c
      .getByRole('row')
      .filter({ hasText: /ATY-OT-/ })
      .first()
      .click();
    await expect(c.getByText('Muestras y ensayos')).toBeVisible({ timeout: 30_000 });
    await expect(
      c.getByText('Los resultados se informan sólo en el informe de ensayo emitido.'),
    ).toBeVisible();

    await nav.getByRole('link', { name: 'Cotizaciones' }).click();
    await expect(c.getByRole('heading', { name: 'Cotizaciones' })).toBeVisible();
    await c
      .getByRole('row')
      .filter({ hasText: 'Enviada' })
      .first()
      .getByText(/ATY-COT-/)
      .click();
    await c.getByRole('button', { name: 'Aceptar cotización' }).click();
    await expect(c.getByText(/Cotización ATY-COT-.* aceptada/)).toBeVisible();

    await nav.getByRole('link', { name: 'Solicitudes' }).click();
    await expect(c.getByRole('heading', { name: 'Solicitudes de servicio' })).toBeVisible();
    await c.getByRole('button', { name: 'Nueva solicitud' }).click();
    await c.getByLabel('Servicio solicitado').fill('Densidad in situ E2E');
    await c.getByLabel('Detalle').fill('Control de compactación de la subrasante del acceso.');
    await c.getByRole('button', { name: 'Enviar solicitud' }).click();
    await expect(c.getByText(/Solicitud ATY-SOL-.* enviada/)).toBeVisible();
    await expect(c.getByText('Densidad in situ E2E')).toBeVisible();
    if (shots) await c.screenshot({ path: `${shots}/71-solicitudes.png`, fullPage: true });
  });

  test('laboratorio: bandeja de solicitudes', async ({ browser }) => {
    const a = await login(browser, 'admin@demo.atylab.local', /Bienvenido/);
    await a
      .getByRole('navigation', { name: 'Menú principal' })
      .getByRole('link', { name: 'Solicitudes' })
      .click();
    await a.getByText('Ensayos de compresión losa piso 6 (demo)').click();
    const dialog = a.getByRole('dialog');
    await expect(dialog.getByText(/Demo Cliente/).first()).toBeVisible();
    if (await dialog.getByRole('button', { name: 'Tomar para revisión' }).isVisible()) {
      await dialog.getByRole('button', { name: 'Tomar para revisión' }).click();
      await expect(a.getByText('Solicitud en revisión')).toBeVisible();
    }
    await dialog.getByLabel('Respuesta al cliente').fill('Le enviamos la cotización.');
    await dialog.getByRole('button', { name: 'Aceptar' }).click();
    await expect(a.getByText('Solicitud aceptada')).toBeVisible();
  });
});
