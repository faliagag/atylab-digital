import { expect, test, type Browser, type Page } from '@playwright/test';

/**
 * Fase 4: equipos y competencias con segregación de funciones.
 * El encargado de equipos registra el equipo y su calibración; la aprueba el jefe de
 * laboratorio; el laboratorista autorizado usa el equipo apto en un ensayo.
 * Requiere la semilla de demostración y el contenido demo (`pnpm demo:content`).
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

async function apiGet(page: Page, path: string) {
  const res = await page.request.get(`/api/v1${path}`);
  expect(res.ok(), `GET ${path}: ${await res.text()}`).toBeTruthy();
  return res.json();
}

const nav = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Menú principal' }).getByRole('link', { name }).click();

test.describe('Fase 4 — equipos y competencias', () => {
  test.setTimeout(180_000);
  test('equipo → calibración → aprobación → uso en ensayo', async ({ browser }) => {
    const code = `E2E-${Date.now().toString(36).toUpperCase()}`;

    // Encargado de equipos registra el equipo: queda no apto sin calibración aprobada
    const enc = await session(browser, 'encargado.equipos@demo.atylab.local');
    await nav(enc, 'Equipos');
    await enc.getByRole('button', { name: 'Nuevo equipo' }).click();
    let dlg = enc.getByRole('dialog');
    await dlg.getByLabel('Código de inventario').fill(code);
    await dlg.getByLabel('Nombre').fill('Termómetro digital E2E');
    await dlg.getByLabel('Categoría').fill('Termómetro');
    await dlg.getByRole('button', { name: 'Guardar' }).click();
    await expect(enc.getByRole('heading', { name: 'Termómetro digital E2E' })).toBeVisible();
    await expect(enc.getByText('No apto').first()).toBeVisible();
    await expect(enc.getByText('Sin calibración aprobada')).toBeVisible();
    const equipmentUrl = enc.url();

    await enc.getByRole('button', { name: 'Calibración' }).click();
    dlg = enc.getByRole('dialog');
    await dlg.getByLabel('N° de certificado').fill(`CERT-${code}`);
    await dlg.getByLabel('Laboratorio de calibración').fill('Laboratorio externo E2E');
    await dlg.getByRole('button', { name: 'Registrar calibración' }).click();
    await expect(enc.getByText('Por aprobar').first()).toBeVisible();
    // Quien registra no puede aprobar
    await expect(enc.getByRole('button', { name: 'Aprobar' })).toBeDisabled();

    // Jefe de laboratorio la ve pendiente y la aprueba
    const jefe = await session(browser, 'jefe.laboratorio@demo.atylab.local');
    await nav(jefe, 'Calibraciones');
    await expect(jefe.getByText(`CERT-${code}`)).toBeVisible();
    if (shots) await jefe.screenshot({ path: `${shots}/30-calibraciones.png`, fullPage: true });
    await jefe.goto(equipmentUrl);
    await jefe.getByRole('button', { name: 'Aprobar' }).click();
    await expect(jefe.getByText('Puede usarse en ensayos.')).toBeVisible();
    if (shots) await jefe.screenshot({ path: `${shots}/31-equipo-apto.png`, fullPage: true });

    // Matriz de competencias
    await nav(jefe, 'Personal y competencias');
    await jefe.getByRole('tab', { name: 'Matriz de autorizaciones' }).click();
    await expect(jefe.getByRole('link', { name: 'Demo Laboratorista' })).toBeVisible();
    if (shots) await jefe.screenshot({ path: `${shots}/32-matriz.png`, fullPage: true });

    // Laboratorista autorizado registra un ensayo con el equipo
    const lab = await session(browser, 'laboratorista@demo.atylab.local');
    const runs = await apiGet(lab, '/test-runs?status=PENDIENTE&pageSize=50');
    const run = runs.data.find((r: { methodVersion: { method: { code: string } } }) =>
      ['DEMO-COMP'].includes(r.methodVersion.method.code),
    );
    test.skip(!run, 'No hay ensayos demo pendientes (ejecute pnpm demo:content)');
    await lab.goto(`/ensayos/${run.id}`);
    await lab.getByLabel(/Carga de rotura/).fill('455.0');
    await lab.getByLabel(/Diámetro/).fill('150.0');
    await lab.getByLabel(`Usar ${code}`).click();
    await lab.getByRole('button', { name: 'Registrar para revisión' }).click();
    await expect(lab.getByText('Por revisar').first()).toBeVisible();
    await expect(lab.getByRole('link', { name: code })).toBeVisible();
    if (shots) await lab.screenshot({ path: `${shots}/33-ensayo-equipos.png`, fullPage: true });
  });
});
