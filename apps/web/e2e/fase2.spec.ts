import { expect, test, type Page } from '@playwright/test';

const ADMIN = {
  email: process.env.E2E_ADMIN_EMAIL ?? 'admin@atylab.local',
  password: process.env.E2E_ADMIN_PASSWORD ?? '',
};
const shots = process.env.E2E_SCREENSHOTS;

/** RUT válido a partir del cuerpo numérico (módulo 11). */
function rut(body: number) {
  let sum = 0;
  let mul = 2;
  for (const d of String(body).split('').reverse()) {
    sum += Number(d) * mul;
    mul = mul === 7 ? 2 : mul + 1;
  }
  const r = 11 - (sum % 11);
  return `${body}-${r === 11 ? '0' : r === 10 ? 'K' : r}`;
}

async function login(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(ADMIN.email);
  await page.getByLabel('Contraseña').fill(ADMIN.password);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByRole('heading', { name: /Bienvenido/ })).toBeVisible();
}

test.describe('Fase 2 — flujo comercial completo', () => {
  test.setTimeout(120_000);
  test('cliente → servicio → cotización → OT → cobro → pago', async ({ page }) => {
    test.skip(!ADMIN.password, 'Defina E2E_ADMIN_PASSWORD');
    const tag = Date.now() % 1_000_000;
    const clientName = `Constructora E2E ${tag} SpA`;
    await login(page);

    // Cliente
    await page
      .getByRole('navigation', { name: 'Menú principal' })
      .getByRole('link', { name: 'Clientes' })
      .click();
    await page.getByRole('button', { name: 'Nuevo cliente' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel('Razón social').fill(clientName);
    await dlg.getByLabel('RUT').fill(rut(77_000_000 + tag));
    await dlg.getByLabel('Región').fill('Metropolitana');
    await dlg.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByRole('heading', { name: clientName })).toBeVisible();
    await page.getByRole('tab', { name: /Contactos/ }).click();
    await page.getByRole('button', { name: 'Agregar contacto' }).click();
    await page.getByRole('dialog').getByLabel('Nombre completo').fill('Ana Pérez');
    await page.getByRole('dialog').getByLabel('Correo').fill('ana.perez@example.com');
    await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByRole('cell', { name: 'Ana Pérez' })).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/10-cliente.png`, fullPage: true });

    // Servicio del catálogo
    await page
      .getByRole('navigation', { name: 'Menú principal' })
      .getByRole('link', { name: 'Comercial' })
      .click();
    await page.getByRole('tab', { name: 'Catálogo de servicios' }).click();
    await page.getByRole('button', { name: 'Nuevo servicio' }).click();
    const sd = page.getByRole('dialog');
    await sd.getByLabel('Código').fill(`E2E-${tag}`);
    await sd.getByLabel('Nombre del servicio').fill(`Servicio de prueba ${tag}`);
    await sd.getByLabel('Categoría').fill('Pruebas E2E');
    await sd.getByLabel('Unidad de cobro').fill('muestra');
    await sd.getByLabel('Precio neto inicial (CLP)').fill('12000');
    await sd.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText(`Servicio de prueba ${tag}`)).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/11-catalogo.png`, fullPage: true });

    // Cotización
    await page.getByRole('link', { name: 'Nueva cotización' }).click();
    await page.getByLabel('Cliente').selectOption({ label: clientName });
    await page
      .getByLabel('Servicio ítem 1')
      .selectOption({ label: `E2E-${tag} · Servicio de prueba ${tag} ($12.000)` });
    await page.getByLabel('Cantidad ítem 1').fill('4');
    await page.getByLabel('Descuento ítem 1').fill('5');
    await expect(page.getByText('$45.600').first()).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/12-cotizacion-nueva.png`, fullPage: true });
    await page.getByRole('button', { name: 'Crear cotización' }).click();
    await expect(page.getByRole('heading', { name: /Cotización ATY-COT-/ })).toBeVisible();
    // 4 × 12.000 = 48.000; −5 % = 45.600; IVA 8.664; total 54.264
    await expect(page.getByText('$54.264')).toBeVisible();
    await page.getByRole('button', { name: 'Marcar como enviada' }).click();
    await expect(page.getByText('Enviada', { exact: true }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Aceptación' }).click();
    await page
      .getByRole('dialog')
      .getByLabel(/Referencia/)
      .fill('OC 4500-E2E');
    await page.getByRole('dialog').getByRole('button', { name: 'Registrar aceptación' }).click();
    await expect(page.getByRole('button', { name: 'Convertir en OT' })).toBeVisible();
    if (shots)
      await page.screenshot({ path: `${shots}/13-cotizacion-aprobada.png`, fullPage: true });
    await page.getByRole('button', { name: 'Convertir en OT' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Crear OT' }).click();

    // Orden de trabajo
    await expect(page.getByRole('heading', { name: /OT ATY-OT-/ })).toBeVisible();
    const step = async (label: string) => {
      await page.getByRole('button', { name: label, exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Confirmar' }).click();
      await expect(page.getByRole('dialog')).toBeHidden();
    };
    await step('Aprobar');
    await step('Iniciar ejecución');
    await page.getByLabel('Estado ítem 1').selectOption('COMPLETADO');
    await expect(page.getByLabel('Estado ítem 1')).toHaveValue('COMPLETADO');
    await step('Enviar a revisión');
    await step('Finalizar');
    if (shots) await page.screenshot({ path: `${shots}/14-ot.png`, fullPage: true });

    // Documento de cobro y pago
    await page.getByRole('button', { name: 'Documento de cobro' }).click();
    await expect(page.getByRole('heading', { name: /Documento de cobro ATY-COB-/ })).toBeVisible();
    await page.getByRole('button', { name: 'Emitir' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Emitir' }).click();
    await expect(page.getByText('Emitida', { exact: true }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Registrar pago' }).click();
    const pd = page.getByRole('dialog');
    await pd.getByLabel('Monto (CLP)').fill('54264');
    await pd.getByRole('button', { name: 'Aplicar a los más antiguos' }).click();
    await pd.getByRole('button', { name: 'Registrar pago' }).click();
    await expect(page.getByText('Pagada', { exact: true }).first()).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/15-cobro.png`, fullPage: true });

    await page.getByRole('link', { name: 'Finanzas' }).first().click();
    await page.getByRole('tab', { name: 'Cuentas por cobrar' }).click();
    await expect(page.getByText('Total por cobrar')).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/16-cxc.png`, fullPage: true });
  });
});
