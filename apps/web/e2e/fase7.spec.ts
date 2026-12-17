import { expect, test, type Browser, type Page } from '@playwright/test';

/**
 * Fase 7: calidad ISO/IEC 17025. Requiere el contenido demo (riesgo, auditoría y no conformidad
 * de ejemplo). Las reglas de cierre (personas distintas, eficacia verificada) se cubren en las
 * pruebas de integración de la API.
 */
const DEMO_PASSWORD = process.env.E2E_DEMO_PASSWORD ?? 'Demo#Atylab2026';
const shots = process.env.E2E_SCREENSHOTS;

async function session(browser: Browser, email: string) {
  const ctx = await browser.newContext();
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

test.describe('Fase 7 — calidad ISO/IEC 17025', () => {
  test.setTimeout(180_000);

  test('queja → no conformidad con tratamiento', async ({ browser }) => {
    const q = await session(browser, 'encargado.calidad@demo.atylab.local');
    await nav(q, 'Calidad ISO 17025');
    await expect(q.getByText('No conformidades abiertas', { exact: true })).toBeVisible();
    if (shots) await q.screenshot({ path: `${shots}/60-calidad.png`, fullPage: true });

    await q.getByRole('tab', { name: 'Quejas' }).click();
    await q.getByRole('button', { name: 'Registrar queja' }).click();
    await q.getByLabel('Reclamante').fill('Reclamante de prueba E2E');
    await q
      .getByLabel('Descripción')
      .fill('El informe llegó con un error de digitación en la obra.');
    await q.getByRole('button', { name: 'Registrar', exact: true }).click();
    const dialog = q.getByRole('dialog');
    await expect(dialog.getByText(/^Queja ATY-QJ-/)).toBeVisible();
    await dialog.getByLabel('Acuse de recibo').fill(new Date().toISOString().slice(0, 10));
    await dialog.getByLabel('Decisión').selectOption('PROCEDENTE');
    await dialog.getByLabel('Respuesta al reclamante').fill('Se emitirá un informe corregido.');
    await dialog.getByRole('button', { name: 'Guardar tratamiento' }).click();
    await expect(q.getByText('Tratamiento guardado')).toBeVisible();
    await dialog.getByRole('button', { name: 'Abrir no conformidad' }).click();

    await expect(q.getByRole('heading', { name: /Queja ATY-QJ-/ })).toBeVisible();
    await expect(q.getByRole('link', { name: /Queja ATY-QJ-/ })).toBeVisible();
    await expect(q.getByText('Falta la evaluación del impacto.')).toBeVisible();
    await q.getByRole('button', { name: 'Tratamiento' }).click();
    await q
      .getByLabel('Evaluación del impacto')
      .fill('Afecta sólo la carátula; los resultados son correctos.');
    await q.getByLabel('¿Requiere acción correctiva?').selectOption('false');
    await q.getByRole('button', { name: 'Guardar tratamiento' }).click();
    await expect(q.getByText('Falta la evaluación del impacto.')).toBeHidden();
    // Quien la registró no puede cerrarla
    await expect(q.getByRole('button', { name: 'Cerrar' })).toBeDisabled();
  });

  test('riesgos, acciones y auditoría con hallazgo', async ({ browser }) => {
    const a = await session(browser, 'admin@demo.atylab.local');
    await nav(a, 'Riesgos');
    await expect(a.getByText('Presión comercial sobre plazos de informes (demo)')).toBeVisible();
    if (shots) await a.screenshot({ path: `${shots}/61-riesgos.png`, fullPage: true });

    await nav(a, 'Acciones correctivas');
    await expect(a.getByText(/instalar registrador automático/)).toBeVisible();

    await nav(a, 'Auditorías');
    await a.getByText('Auditoría interna de ensayos de hormigón (demo)').click();
    // Idempotente: en una segunda ejecución la auditoría demo ya está en ejecución
    const start = a.getByRole('button', { name: 'Iniciar' });
    await expect(start.or(a.getByRole('button', { name: 'Hallazgo' }))).toBeVisible();
    if (await start.isVisible()) {
      await start.click();
      await expect(a.getByText('Auditoría iniciada')).toBeVisible();
    }
    await a.getByRole('button', { name: 'Hallazgo' }).click();
    await a.getByLabel('Cláusula / requisito').fill('7.5');
    await a
      .getByLabel('Descripción')
      .fill('Registros técnicos sin la identificación de quien revisó.');
    await a.getByRole('button', { name: 'Registrar', exact: true }).click();
    await expect(a.getByText('Hallazgo registrado y no conformidad abierta')).toBeVisible();
    await a
      .getByRole('link', { name: /^ATY-NC-/ })
      .last()
      .click();
    await expect(a.getByText(/Hallazgo \d+ de ATY-AUD-/)).toBeVisible();
    if (shots) await a.screenshot({ path: `${shots}/62-no-conformidad.png`, fullPage: true });
  });
});
