import { expect, test, type Browser, type Page } from '@playwright/test';

/**
 * Fase 5: informe de ensayo (prepara el jefe, emite el aprobador) y gestión documental
 * (sube el encargado de calidad, aprueba otra persona). Requiere el contenido demo.
 */
const DEMO_PASSWORD = process.env.E2E_DEMO_PASSWORD ?? 'Demo#Atylab2026';
const shots = process.env.E2E_SCREENSHOTS;
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

async function session(browser: Browser, email: string) {
  const ctx = await browser.newContext({ acceptDownloads: true });
  const page = await ctx.newPage();
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByRole('heading', { name: /Bienvenido/ })).toBeVisible();
  return page;
}
const nav = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Menú principal' }).getByRole('link', { name }).click();

test.describe('Fase 5 — informes y gestión documental', () => {
  test.setTimeout(180_000);

  test('informe: borrador → emisión por otra persona → PDF', async ({ browser }) => {
    const jefe = await session(browser, 'jefe.laboratorio@demo.atylab.local');
    await nav(jefe, 'Informes');
    await jefe.getByRole('button', { name: 'Nuevo informe' }).click();
    const dlg = jefe.getByRole('dialog');
    const wo = dlg.getByLabel('Orden de trabajo');
    await expect(wo.locator('option').nth(1)).toBeAttached();
    await wo.selectOption({ index: 1 });
    await dlg.getByLabel('Asunto del informe').fill('Informe E2E de compresión');
    await dlg.getByRole('checkbox').first().click();
    await dlg.getByRole('button', { name: 'Crear borrador' }).click();
    await expect(jefe.getByRole('heading', { name: /Informe ATY-INF-/ })).toBeVisible();
    await expect(jefe.getByText('Borrador', { exact: true })).toBeVisible();
    await expect(jefe.getByRole('button', { name: 'Emitir' })).toBeDisabled();
    const preview = jefe.waitForEvent('download');
    await jefe.getByRole('button', { name: 'Vista previa' }).click();
    expect((await preview).suggestedFilename()).toMatch(/borrador\.pdf$/);
    const url = jefe.url();

    const ap = await session(browser, 'aprobador.informes@demo.atylab.local');
    await ap.goto(url);
    await ap.getByRole('button', { name: 'Emitir' }).click();
    await ap.getByRole('dialog').getByRole('button', { name: 'Emitir' }).click();
    await expect(ap.getByRole('button', { name: 'Descargar PDF' })).toBeVisible();
    await expect(ap.getByText('Emitido', { exact: true })).toBeVisible();
    if (shots) await ap.screenshot({ path: `${shots}/40-informe-emitido.png`, fullPage: true });
    const dl = ap.waitForEvent('download');
    await ap.getByRole('button', { name: 'Descargar PDF' }).click();
    expect((await dl).suggestedFilename()).toMatch(/^ATY-INF-\d{4}-\d{5}-rev0\.pdf$/);
  });

  test('documento: versión subida por calidad y aprobada por otra persona', async ({ browser }) => {
    const code = `PG-E2E-${Date.now().toString(36).toUpperCase().slice(-5)}`;
    const cal = await session(browser, 'encargado.calidad@demo.atylab.local');
    await nav(cal, 'Gestión documental');
    await cal.getByRole('button', { name: 'Nuevo documento' }).click();
    const dlg = cal.getByRole('dialog');
    await dlg.getByLabel('Código').fill(code);
    await dlg.getByLabel('Título').fill('Procedimiento E2E');
    await dlg.getByRole('button', { name: 'Guardar' }).click();
    await expect(cal.getByRole('heading', { name: new RegExp(code) })).toBeVisible();
    await cal.getByRole('button', { name: 'Nueva versión' }).click();
    const up = cal.getByRole('dialog');
    await up
      .getByLabel('Archivo')
      .setInputFiles({ name: `${code}.pdf`, mimeType: 'application/pdf', buffer: PDF });
    await up.getByLabel('Descripción del cambio').fill('Primera emisión E2E');
    await up.getByRole('button', { name: 'Subir' }).click();
    await expect(cal.getByRole('cell', { name: 'Borrador', exact: true })).toBeVisible();
    await expect(cal.getByRole('button', { name: 'Aprobar' })).toBeDisabled();
    const url = cal.url();

    const admin = await session(browser, 'admin@demo.atylab.local');
    await admin.goto(url);
    await admin.getByRole('button', { name: 'Aprobar' }).click();
    await admin.getByRole('dialog').getByRole('button', { name: 'Aprobar' }).click();
    await expect(admin.getByRole('cell', { name: 'Vigente', exact: true })).toBeVisible();
    if (shots) await admin.screenshot({ path: `${shots}/41-documento.png`, fullPage: true });
    const dl = admin.waitForEvent('download');
    await admin.getByRole('button', { name: 'Versión vigente' }).click();
    expect((await dl).suggestedFilename()).toBe(`${code}-v1.pdf`);
  });
});
