import { expect, test } from '@playwright/test';

const ADMIN = {
  email: process.env.E2E_ADMIN_EMAIL ?? 'admin@atylab.local',
  password: process.env.E2E_ADMIN_PASSWORD ?? '',
};
const LAB = {
  email: 'laboratorista@demo.atylab.local',
  password: process.env.DEMO_PASSWORD ?? 'Demo#Atylab2026',
};
const shots = process.env.E2E_SCREENSHOTS;

/** RUT válido y distinto en cada ejecución (la base de desarrollo conserva los usuarios creados). */
function uniqueRut() {
  const body = 10_000_000 + (Date.now() % 9_000_000);
  let sum = 0;
  let mul = 2;
  for (const d of String(body).split('').reverse()) {
    sum += Number(d) * mul;
    mul = mul === 7 ? 2 : mul + 1;
  }
  const r = 11 - (sum % 11);
  return `${body}-${r === 11 ? '0' : r === 10 ? 'K' : r}`;
}

test.describe('Fase 1 — plataforma base', () => {
  test('rechaza credenciales inválidas con mensaje en español', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Correo electrónico').fill('nadie@atylab.local');
    await page.getByLabel('Contraseña').fill('Incorrecta#2026');
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'incorrectos' })).toContainText(
      'Correo o contraseña incorrectos',
    );
    if (shots) await page.screenshot({ path: `${shots}/01-login.png`, fullPage: true });
  });

  test('el administrador ingresa, ve el menú completo, usuarios, roles y bitácora', async ({
    page,
  }) => {
    test.skip(!ADMIN.password, 'Defina E2E_ADMIN_PASSWORD');
    await page.goto('/login');
    await page.getByLabel('Correo electrónico').fill(ADMIN.email);
    await page.getByLabel('Contraseña').fill(ADMIN.password);
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await expect(page.getByRole('heading', { name: /Bienvenido/ })).toBeVisible();
    await expect(page.getByText('Usuarios activos')).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/02-inicio.png`, fullPage: true });

    await page
      .getByRole('navigation', { name: 'Menú principal' })
      .getByRole('link', { name: 'Usuarios y permisos' })
      .click();
    await expect(page.getByRole('heading', { name: 'Usuarios y permisos' })).toBeVisible();
    await expect(page.getByText('laboratorista@demo.atylab.local')).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/03-usuarios.png`, fullPage: true });

    await page.getByRole('button', { name: 'Nuevo usuario' }).click();
    const email = `e2e.${Date.now()}@atylab.local`;
    await page.getByRole('dialog').getByLabel('Nombre completo').fill('Usuaria Prueba E2E');
    await page.getByRole('dialog').getByLabel('Correo electrónico').fill(email);
    await page.getByLabel('RUT', { exact: true }).fill(uniqueRut());
    await page.getByRole('dialog').getByText('Laboratorista', { exact: true }).click();
    if (shots) await page.screenshot({ path: `${shots}/04-nuevo-usuario.png` });
    await page.getByRole('button', { name: 'Crear usuario' }).click();
    await expect(page.getByRole('heading', { name: 'Contraseña temporal' })).toBeVisible();
    await page.getByRole('button', { name: 'Entendido' }).click();
    await page.getByPlaceholder('Buscar por nombre, correo o RUT').fill(email);
    await expect(page.getByText(email)).toBeVisible();

    await page.goto('/usuarios/roles');
    await page.getByRole('button', { name: /^Laboratorista/ }).click();
    await expect(page.getByRole('heading', { name: /Laboratorista/ })).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/05-roles.png`, fullPage: true });

    await page.goto('/bitacora');
    await page.getByRole('button', { name: 'Verificar integridad' }).click();
    await expect(page.getByText(/Cadena íntegra/).first()).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/06-bitacora.png`, fullPage: true });
  });

  test('un laboratorista sólo ve los módulos autorizados', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Correo electrónico').fill(LAB.email);
    await page.getByLabel('Contraseña').fill(LAB.password);
    await page.getByRole('button', { name: 'Ingresar' }).click();
    const nav = page.getByRole('navigation', { name: 'Menú principal' });
    await expect(nav.getByText('Muestras')).toBeVisible();
    await expect(nav.getByText('Usuarios y permisos')).toHaveCount(0);
    await expect(nav.getByText('Finanzas')).toHaveCount(0);
    await page.goto('/usuarios');
    await expect(page.getByText('Acceso no autorizado')).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/07-laboratorista.png`, fullPage: true });
  });
});

test.describe('Portada pública', () => {
  test('muestra la portada sin sesión y lleva al ingreso de la intranet', async ({ page }) => {
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: 'Control de calidad que construye confianza.' }),
    ).toBeVisible();
    await expect(page.getByText('LE 565').first()).toBeVisible();
    await page.getByRole('banner').getByRole('link', { name: 'Intranet' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByLabel('Correo electrónico')).toBeVisible();
  });
});
