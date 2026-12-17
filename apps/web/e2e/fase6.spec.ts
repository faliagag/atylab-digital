import { readFile } from 'node:fs/promises';
import { expect, test, type Browser, type Page } from '@playwright/test';

/**
 * Fase 6: pantallas de firma electrónica y portal público de verificación.
 * Requiere el contenido demo (un informe emitido). No se generan firmas: la plataforma sólo
 * valida PDF firmados por su titular (cubierto por las pruebas de integración de la API).
 */
const DEMO_PASSWORD = process.env.E2E_DEMO_PASSWORD ?? 'Demo#Atylab2026';
const shots = process.env.E2E_SCREENSHOTS;
const CODE = /[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}/;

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

test.describe('Fase 6 — firma electrónica y verificación pública', () => {
  test.setTimeout(180_000);

  test('firmante: informes, certificados y autoridades', async ({ browser }) => {
    const f = await session(browser, 'firmante@demo.atylab.local');
    await nav(f, 'Firma electrónica');
    await expect(f.getByRole('heading', { name: 'Firma electrónica' })).toBeVisible();
    await expect(f.getByText('Informes emitidos')).toBeVisible();
    await f.getByRole('tab', { name: 'Certificados' }).click();
    await expect(f.getByText('Mis certificados de firma')).toBeVisible();
    await expect(f.getByText(/Nunca entregue su clave privada/)).toBeVisible();
    await f.getByRole('tab', { name: /Autoridades/ }).click();
    await expect(f.getByText('Autoridades de confianza', { exact: true })).toBeVisible();
    if (shots) await f.screenshot({ path: `${shots}/50-firma.png`, fullPage: true });
  });

  test('portal público: estado del informe y comparación local de la copia', async ({
    browser,
  }) => {
    const ap = await session(browser, 'aprobador.informes@demo.atylab.local');
    await nav(ap, 'Informes');
    await ap
      .getByRole('row')
      .filter({ hasText: 'Emitido' })
      .first()
      .getByText(/ATY-INF-/)
      .click();
    await expect(ap.getByText('Firma electrónica', { exact: false }).first()).toBeVisible();
    const code = (await ap.locator('main').innerText()).match(CODE)?.[0];
    expect(code).toBeTruthy();
    const dl = ap.waitForEvent('download');
    await ap.getByRole('button', { name: /PDF (para firmar|oficial firmado)/ }).click();
    const file = await (await dl).path();

    // Sin sesión
    const ctx = await browser.newContext();
    const pub = await ctx.newPage();
    await pub.goto('/verificar');
    await pub.getByLabel('Código de verificación').fill(code!.toLowerCase());
    await pub.getByRole('button', { name: 'Verificar' }).click();
    await expect(pub.getByText('Vigente', { exact: true })).toBeVisible();
    await expect(pub.getByText(/Informe auténtico emitido/)).toBeVisible();
    await pub.getByLabel('PDF a comparar').setInputFiles({
      name: 'informe.pdf',
      mimeType: 'application/pdf',
      buffer: await readFile(file),
    });
    await expect(pub.getByText(/es idéntico (al|a la)/)).toBeVisible();
    if (shots) await pub.screenshot({ path: `${shots}/51-verificacion.png`, fullPage: true });
    await pub.getByLabel('PDF a comparar').setInputFiles({
      name: 'otro.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n%%EOF\n'),
    });
    await expect(pub.getByText(/no coincide con ninguna versión/)).toBeVisible();

    await pub.goto('/verificar/AAAA-BBBB-CCCC');
    await expect(pub.getByText(/No existe un informe emitido/)).toBeVisible();
  });
});
