import { expect, test, type Browser, type Page } from '@playwright/test';

/**
 * Fase 3: flujo de laboratorio con segregación de funciones real.
 * Redacta el método el administrador; lo publica el jefe de laboratorio; ejecuta el
 * laboratorista y aprueba el revisor técnico (usuarios de la semilla de demostración).
 */
const ADMIN = {
  email: process.env.E2E_ADMIN_EMAIL ?? 'admin@atylab.local',
  password: process.env.E2E_ADMIN_PASSWORD ?? '',
};
const DEMO_PASSWORD = process.env.E2E_DEMO_PASSWORD ?? 'Demo#Atylab2026';
const shots = process.env.E2E_SCREENSHOTS;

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

async function session(browser: Browser, email: string, password: string) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByRole('heading', { name: /Bienvenido/ })).toBeVisible();
  return page;
}

/** Llamada a la API con la sesión del navegador (cookies + token CSRF). */
async function apiCall(page: Page, method: 'get' | 'post', path: string, data?: unknown) {
  const csrf = (await page.context().cookies()).find((c) => c.name === 'atylab_csrf')?.value;
  const res = await page.request[method](`/api/v1${path}`, {
    data,
    headers: { 'x-csrf-token': csrf ?? '' },
  });
  expect(res.ok(), `${method.toUpperCase()} ${path}: ${await res.text()}`).toBeTruthy();
  return res.json();
}

/** Elige la opción cuyo texto contiene el fragmento indicado. */
async function choose(select: ReturnType<Page['getByLabel']>, fragment: string) {
  const value = await select.locator('option', { hasText: fragment }).first().getAttribute('value');
  await select.selectOption(value ?? '');
}

const nav = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Menú principal' }).getByRole('link', { name }).click();

test.describe('Fase 3 — laboratorio', () => {
  test.setTimeout(180_000);
  test('método → publicación → recepción → ensayo → revisión → resultado', async ({ browser }) => {
    test.skip(!ADMIN.password, 'Defina E2E_ADMIN_PASSWORD');
    const tag = Date.now() % 1_000_000;
    const admin = await session(browser, ADMIN.email, ADMIN.password);

    // Preparación comercial por API (ya cubierta por la prueba de la Fase 2).
    const client = await apiCall(admin, 'post', '/clients', {
      legalName: `Inmobiliaria Lab E2E ${tag} SpA`,
      rut: rut(76_000_000 + tag),
    });
    const service = await apiCall(admin, 'post', '/service-catalog', {
      code: `E2E-LAB-${tag}`,
      name: `Compresión de probetas E2E ${tag}`,
      category: 'Hormigón',
      unit: 'probeta',
      initialPrice: 12000,
    });
    const branches = await apiCall(admin, 'get', '/branches');
    const wo = await apiCall(admin, 'post', '/work-orders', {
      clientId: client.id,
      branchId: (branches.data ?? branches)[0].id,
      items: [{ serviceId: service.id, quantity: '1' }],
    });
    let v = wo.version;
    for (const to of ['PENDIENTE_APROBACION', 'APROBADA'])
      v = (await apiCall(admin, 'post', `/work-orders/${wo.id}/transition`, { to, version: v }))
        .version;

    // Tipo de muestra y método (administrador redacta)
    await nav(admin, 'Laboratorio');
    await admin.getByRole('tab', { name: 'Tipos de muestra' }).click();
    await admin.getByRole('button', { name: 'Nuevo tipo de muestra' }).click();
    let dlg = admin.getByRole('dialog');
    await dlg.getByLabel('Código').fill(`PH-${tag}`);
    await dlg.getByLabel('Material').fill('Hormigón');
    await dlg.getByLabel('Nombre').fill(`Probeta cilíndrica ${tag}`);
    await dlg.getByRole('button', { name: 'Guardar' }).click();
    await expect(admin.getByRole('cell', { name: `Probeta cilíndrica ${tag}` })).toBeVisible();

    await admin.getByRole('tab', { name: 'Métodos de ensayo' }).click();
    await admin.getByRole('button', { name: 'Nuevo método' }).click();
    dlg = admin.getByRole('dialog');
    const methodName = `Resistencia a compresión E2E ${tag}`;
    await dlg.getByLabel('Código').fill(`RC-${tag}`);
    await dlg.getByLabel('Área').fill('Hormigón');
    await dlg.getByLabel('Nombre del ensayo').fill(methodName);
    await dlg.getByRole('button', { name: 'Guardar' }).click();
    await expect(admin.getByRole('heading', { name: new RegExp(methodName) })).toBeVisible();

    await admin.getByRole('button', { name: 'Nueva versión' }).click();
    await admin.getByRole('button', { name: 'Agregar dato' }).click();
    await admin.getByLabel('Identificador entrada 1').fill('carga');
    await admin.getByLabel('Nombre entrada 1').fill('Carga de rotura');
    await admin.getByLabel('Unidad entrada 1').fill('kN');
    await admin.getByRole('button', { name: 'Agregar dato' }).click();
    await admin.getByLabel('Identificador entrada 2').fill('diametro');
    await admin.getByLabel('Nombre entrada 2').fill('Diámetro');
    await admin.getByLabel('Unidad entrada 2').fill('mm');
    await admin.getByRole('button', { name: 'Agregar resultado' }).click();
    await admin.getByLabel('Identificador resultado 1').fill('resistencia');
    await admin.getByLabel('Nombre resultado 1').fill('Resistencia');
    await admin.getByLabel('Unidad resultado 1').fill('MPa');
    await admin
      .getByLabel('Fórmula resultado 1')
      .fill('carga * 1000 / (pi * pow(diametro / 2, 2))');
    await admin.getByLabel('Decimales resultado 1').fill('1');
    await admin.getByLabel('Valor de prueba carga').fill('450.5');
    await admin.getByLabel('Valor de prueba diametro').fill('150.2');
    await admin.getByRole('button', { name: 'Calcular' }).click();
    await expect(admin.getByRole('cell', { name: /25[,.]4/ }).first()).toBeVisible();
    await admin.getByRole('button', { name: 'Guardar borrador' }).click();
    await expect(
      admin.getByText('Borrador pendiente').or(admin.getByText('BORRADOR')).first(),
    ).toBeVisible();
    // El redactor no puede publicar su propio borrador
    await expect(admin.getByRole('button', { name: 'Aprobar y publicar' })).toBeDisabled();
    const methodUrl = admin.url();
    if (shots) await admin.screenshot({ path: `${shots}/20-metodo-borrador.png`, fullPage: true });

    // Jefe de laboratorio publica
    const jefe = await session(browser, 'jefe.laboratorio@demo.atylab.local', DEMO_PASSWORD);
    await jefe.goto(methodUrl);
    await jefe.getByRole('button', { name: 'Aprobar y publicar' }).click();
    await expect(jefe.getByText('Vigente').first()).toBeVisible();

    // Fase 4: el laboratorista necesita autorización vigente para ejecutar el método
    const methodId = methodUrl.split('/').pop()!;
    const people = await apiCall(jefe, 'get', '/personnel');
    const labPerson = people.find((p: { fullName: string }) => p.fullName === 'Demo Laboratorista');
    await apiCall(jefe, 'post', '/personnel/authorizations', {
      userId: labPerson.id,
      methodId,
      basis: 'Autorización de prueba E2E: ensayos supervisados.',
    });

    // Recepción de muestra
    await nav(jefe, 'Muestras');
    await jefe.getByRole('button', { name: 'Recepcionar muestra' }).click();
    dlg = jefe.getByRole('dialog');
    await choose(dlg.getByLabel('Orden de trabajo'), wo.folio);
    await choose(dlg.getByLabel('Tipo de muestra'), `Probeta cilíndrica ${tag}`);
    await dlg.getByLabel('Descripción').fill('Probeta 15x30 cm, losa piso 3');
    await dlg.getByLabel('Identificación del cliente').fill('P-301');
    await dlg.getByLabel('Cantidad').fill('1');
    await dlg.getByLabel('Unidad').fill('probeta');
    await dlg.getByRole('checkbox', { name: methodName }).check();
    await dlg.getByRole('button', { name: 'Recepcionar' }).click();
    await expect(jefe.getByRole('heading', { name: /ATY-M-/ })).toBeVisible();
    if (shots) await jefe.screenshot({ path: `${shots}/21-muestra.png`, fullPage: true });

    // Asignación al laboratorista
    await jefe
      .getByRole('link', { name: /ATY-E-/ })
      .first()
      .click();
    await expect(jefe.getByRole('heading', { name: /Ensayo ATY-E-/ })).toBeVisible();
    const runUrl = jefe.url();
    await jefe.getByRole('button', { name: 'Asignar' }).click();
    await choose(jefe.getByRole('dialog').getByLabel('Responsable'), 'Laboratorista');
    await jefe.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
    await expect(jefe.getByRole('dialog')).toBeHidden();

    // Laboratorista registra datos
    const lab = await session(browser, 'laboratorista@demo.atylab.local', DEMO_PASSWORD);
    await lab.goto(runUrl);
    await lab.getByLabel(/Carga de rotura/).fill('450.5');
    await lab.getByLabel(/Diámetro/).fill('150.2');
    await lab.getByRole('button', { name: 'Registrar para revisión' }).click();
    await expect(lab.getByText('Por revisar').first()).toBeVisible();
    await expect(lab.getByRole('button', { name: 'Aprobar' })).toHaveCount(0);
    if (shots) await lab.screenshot({ path: `${shots}/22-ensayo-registrado.png`, fullPage: true });

    // Revisor técnico aprueba
    const rev = await session(browser, 'revisor.tecnico@demo.atylab.local', DEMO_PASSWORD);
    await nav(rev, 'Ensayos');
    await rev.getByRole('tab', { name: 'Por revisar' }).click();
    await rev.goto(runUrl);
    await rev.getByRole('button', { name: 'Aprobar' }).click();
    await rev.getByRole('dialog').getByLabel('Nota de revisión (opcional)').fill('Conforme');
    await rev.getByRole('dialog').getByRole('button', { name: 'Aprobar' }).click();
    await expect(rev.getByText('Aprobado').first()).toBeVisible();

    // Resultado vigente
    await nav(rev, 'Resultados');
    await expect(rev.getByRole('cell', { name: 'P-301' }).first()).toBeVisible();
    await expect(rev.getByText(/25[,.]4/).first()).toBeVisible();
    if (shots) await rev.screenshot({ path: `${shots}/23-resultados.png`, fullPage: true });
  });
});
