/**
 * Contenido de DEMOSTRACIÓN para presentar la plataforma (clientes, cotizaciones, OT,
 * cobros, métodos, muestras y ensayos ficticios).
 *
 * Se carga a través de la API real (no escribe directo en la base): así respeta reglas de
 * negocio, folios, permisos, segregación de funciones y bitácora. Requiere la API levantada
 * y la semilla de usuarios demo (`pnpm db:seed:demo`). Es idempotente: si ya existe el
 * cliente marcador, no hace nada.
 *
 * Todo lo creado lleva "(demo)" en el nombre. El método de ensayo es un EJEMPLO ilustrativo,
 * sin referencia normativa: no corresponde a un procedimiento validado de ATYLAB.
 *
 * Variables: DEMO_API_URL (por defecto http://localhost:4000), DEMO_PASSWORD (usuarios
 * demo); opcionalmente DEMO_ADMIN_EMAIL/DEMO_ADMIN_PASSWORD para usar otro superadministrador.
 */
import 'dotenv/config';

const API = `${process.env.DEMO_API_URL ?? 'http://localhost:4000'}/api/v1`;
const DEMO_PASSWORD = process.env.DEMO_PASSWORD ?? 'Demo#Atylab2026';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

class Session {
  private cookies = new Map<string, string>();
  constructor(readonly name: string) {}

  private store(res: Response) {
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair!.indexOf('=');
      this.cookies.set(pair!.slice(0, i), pair!.slice(i + 1));
    }
  }

  async call(method: string, path: string, body?: unknown): Promise<Json> {
    const headers: Record<string, string> = {
      cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
    };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (method !== 'GET') headers['x-csrf-token'] = this.cookies.get('atylab_csrf') ?? '';
    const res = await fetch(`${API}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    this.store(res);
    const text = await res.text();
    const json = text ? JSON.parse(text) : {};
    if (!res.ok) throw new Error(`${this.name} ${method} ${path} → ${res.status}: ${text}`);
    return json;
  }

  async login(email: string, password: string) {
    const r = await this.call('POST', '/auth/login', { email, password });
    if (r.mfaRequired) throw new Error(`${email} tiene MFA activo; use un usuario sin MFA`);
    return this;
  }
}

const iso = (days: number) => {
  const d = new Date(Date.now() + days * 86_400_000);
  return d.toISOString().slice(0, 10);
};

async function main() {
  // Por defecto usa el superadministrador demo creado por seed-demo.ts.
  const adminEmail = process.env.DEMO_ADMIN_EMAIL ?? 'admin@demo.atylab.local';
  const adminPassword = process.env.DEMO_ADMIN_PASSWORD ?? DEMO_PASSWORD;

  const admin = await new Session('admin').login(adminEmail, adminPassword);
  const methods = await admin.call('GET', '/test-methods?q=DEMO-COMP');
  const existing = (methods.data ?? []).find((m: Json) => m.code === 'DEMO-COMP');
  if (existing) {
    // Instalaciones anteriores a la Fase 4: completa equipos y autorizaciones si faltan.
    const added = await seedMetrology(existing.id as string);
    console.log(
      added
        ? 'Equipos, calibraciones y autorizaciones de demostración cargados.'
        : 'El contenido de demostración ya existe. Nada que hacer.',
    );
    return;
  }
  // Reutiliza lo creado por una ejecución anterior interrumpida (campos únicos).
  const findOr = async (list: string, match: (x: Json) => boolean, create: () => Promise<Json>) =>
    ((await admin.call('GET', list)).data ?? []).find(match) ?? create();
  const branches = await admin.call('GET', '/branches');
  const branchId = (branches.data ?? branches)[0].id as string;

  // Clientes y obras
  const clients = [];
  for (const [legalName, rut, commune] of [
    ['Constructora Cordillera (demo) SpA', '76543210-3', 'Las Condes'],
    ['Inmobiliaria Pacífico Sur (demo) Ltda.', '77654321-7', 'Viña del Mar'],
    ['Ingeniería Vial Andina (demo) SpA', '76111222-8', 'Rancagua'],
  ] as const) {
    clients.push(
      await findOr(
        `/clients?q=${encodeURIComponent(legalName)}`,
        (c) => c.rut.replace(/\./g, '') === rut,
        () =>
          admin.call('POST', '/clients', {
            legalName,
            rut,
            commune,
            region:
              commune === 'Viña del Mar'
                ? 'Valparaíso'
                : commune === 'Rancagua'
                  ? "O'Higgins"
                  : 'Metropolitana',
          }),
      ),
    );
  }
  const [c1, c2, c3] = clients as [Json, Json, Json];
  const p1 = await admin.call('POST', '/projects', {
    name: 'Edificio Los Almendros (demo)',
    clientId: c1.id,
    commune: 'Las Condes',
    region: 'Metropolitana',
    startDate: iso(-60),
  });
  await admin.call('POST', '/projects', {
    name: 'Condominio Borde Mar (demo)',
    clientId: c2.id,
    commune: 'Viña del Mar',
    region: 'Valparaíso',
    startDate: iso(-20),
  });

  // Catálogo
  const svc: Json[] = [];
  for (const [code, name, category, unit, price] of [
    ['DEMO-HOR-01', 'Ensayo de compresión de probetas (demo)', 'Hormigón', 'probeta', 9500],
    ['DEMO-SUE-01', 'Densidad in situ (demo)', 'Suelos', 'punto', 18000],
    ['DEMO-ASF-01', 'Extracción de testigos asfálticos (demo)', 'Asfalto', 'testigo', 32000],
  ] as const) {
    svc.push(
      await findOr(
        `/service-catalog?q=${code}`,
        (x) => x.code === code,
        () =>
          admin.call('POST', '/service-catalog', {
            code,
            name,
            category,
            unit,
            initialPrice: price,
          }),
      ),
    );
  }

  // Cotizaciones: una convertida en OT, una enviada, una en borrador
  const q1 = await admin.call('POST', '/quotations', {
    clientId: c1.id,
    projectId: p1.id,
    validUntil: iso(30),
    items: [{ serviceId: svc[0]!.id, quantity: '12', discountPct: '5' }],
    notes: 'Control de hormigón losa piso 3 a 5.',
  });
  let v = (await admin.call('POST', `/quotations/${q1.id}/send`, { version: q1.version })).version;
  v = (
    await admin.call('POST', `/quotations/${q1.id}/approve`, { version: v, note: 'OC demo 1001' })
  ).version;
  const conv = await admin.call('POST', `/quotations/${q1.id}/convert`, { version: v, branchId });
  const wo1 = conv.workOrder as Json;
  let wv = wo1.version;
  for (const to of ['APROBADA', 'EN_EJECUCION'])
    wv = (await admin.call('POST', `/work-orders/${wo1.id}/transition`, { to, version: wv }))
      .version;
  const wo1Items = (await admin.call('GET', `/work-orders/${wo1.id}`)).items as Json[];

  const q2 = await admin.call('POST', '/quotations', {
    clientId: c2.id,
    validUntil: iso(20),
    items: [
      { serviceId: svc[1]!.id, quantity: '8' },
      { serviceId: svc[0]!.id, quantity: '6' },
    ],
  });
  await admin.call('POST', `/quotations/${q2.id}/send`, { version: q2.version });
  await admin.call('POST', '/quotations', {
    clientId: c3.id,
    validUntil: iso(15),
    items: [{ serviceId: svc[2]!.id, quantity: '4' }],
  });

  // Cobro y pago parcial de una OT manual finalizada
  const wo2 = await admin.call('POST', '/work-orders', {
    clientId: c3.id,
    branchId,
    items: [{ serviceId: svc[2]!.id, quantity: '3' }],
  });
  wv = wo2.version;
  for (const to of ['PENDIENTE_APROBACION', 'APROBADA'])
    wv = (await admin.call('POST', `/work-orders/${wo2.id}/transition`, { to, version: wv }))
      .version;
  const inv = await admin.call('POST', '/finance/invoices', {
    clientId: c3.id,
    workOrderId: wo2.id,
  });
  const issued = await admin.call('POST', `/finance/invoices/${inv.id}/issue`, {
    version: inv.version,
    issueDate: iso(-35),
    dueDate: iso(-5),
  });
  await admin.call('POST', '/finance/payments', {
    clientId: c3.id,
    paidAt: iso(-2),
    amount: 50_000,
    method: 'TRANSFERENCIA',
    reference: 'TRF-DEMO-01',
    allocations: [{ invoiceId: issued.id, amount: 50_000 }],
  });

  // Laboratorio: el administrador redacta; el jefe de laboratorio publica
  const type =
    ((await admin.call('GET', '/sample-types')) as unknown as Json[]).find(
      (t) => t.code === 'DEMO-PROB',
    ) ??
    (await admin.call('POST', '/sample-types', {
      code: 'DEMO-PROB',
      name: 'Probeta cilíndrica (demo)',
      material: 'Hormigón',
      description: 'Tipo de muestra de demostración.',
    }));
  const method = await admin.call('POST', '/test-methods', {
    code: 'DEMO-COMP',
    name: 'Compresión de probeta (ejemplo demo)',
    area: 'Hormigón',
    description:
      'Método de EJEMPLO para la demostración. No corresponde a un procedimiento validado de ATYLAB ni cita una norma.',
  });
  const draft = await admin.call('POST', `/test-methods/${method.id}/draft`, {
    definition: {
      inputs: [
        { key: 'carga', label: 'Carga de rotura', unit: 'kN', min: '0' },
        { key: 'diametro', label: 'Diámetro', unit: 'mm', min: '1' },
      ],
      outputs: [
        {
          key: 'area',
          label: 'Área',
          unit: 'mm²',
          formula: 'pi * (diametro / 2) ^ 2',
          decimals: 1,
          reported: false,
        },
        {
          key: 'resistencia',
          label: 'Resistencia',
          unit: 'MPa',
          formula: 'carga * 1000 / area',
          decimals: 1,
        },
      ],
    },
  });
  const jefe = await new Session('jefe').login('jefe.laboratorio@demo.atylab.local', DEMO_PASSWORD);
  await jefe.call('POST', `/test-methods/${method.id}/versions/${draft.id}/publish`);

  // Muestras y ensayos en distintos estados
  const assignees = await jefe.call('GET', '/test-runs/assignees');
  const labUser = (assignees as unknown as Json[]).find((u) => u.fullName === 'Demo Laboratorista');
  if (!labUser) throw new Error('No se encontró el usuario demo laboratorista');
  const lab = await new Session('lab').login('laboratorista@demo.atylab.local', DEMO_PASSWORD);
  await seedMetrology(method.id);
  const equipment = await jefe.call('GET', '/equipment?q=DEMO&apto=true');
  const equipmentIds = (equipment.data as Json[]).map((e) => e.id as string);
  const rev = await new Session('rev').login('revisor.tecnico@demo.atylab.local', DEMO_PASSWORD);

  const samples: [string, string, string, 'aprobar' | 'registrar' | 'asignar'][] = [
    ['Probeta 15×30 cm, losa piso 3', 'P3-01', '452.3', 'aprobar'],
    ['Probeta 15×30 cm, losa piso 3', 'P3-02', '438.9', 'aprobar'],
    ['Probeta 15×30 cm, losa piso 4', 'P4-01', '461.0', 'registrar'],
    ['Probeta 15×30 cm, losa piso 5', 'P5-01', '', 'asignar'],
  ];
  for (const [description, ref, carga, until] of samples) {
    const s = await jefe.call('POST', '/samples', {
      workOrderId: wo1.id,
      workOrderItemId: wo1Items[0]?.id,
      sampleTypeId: type.id,
      description,
      clientReference: ref,
      quantity: '1',
      unit: 'probeta',
      condition: 'ADECUADA',
      storageLocation: 'Cámara húmeda A',
      methodIds: [method.id],
    });
    const runId = s.testRuns[0].id as string;
    let r = await jefe.call('GET', `/test-runs/${runId}`);
    r = await jefe.call('POST', `/test-runs/${runId}/assign`, {
      assignedToId: labUser.id,
      version: r.version,
    });
    if (until === 'asignar') continue;
    r = await lab.call('PUT', `/test-runs/${runId}/data`, {
      inputs: { carga, diametro: '150.1' },
      conditions: 'Temperatura 21 °C',
      equipmentIds,
      submit: true,
      version: r.version,
    });
    if (until === 'registrar') continue;
    await rev.call('POST', `/test-runs/${runId}/approve`, { version: r.version, note: 'Conforme' });
  }
  console.log('Contenido de demostración cargado.');
}

/**
 * Equipos ficticios con calibraciones aprobadas (registra el encargado de equipos, aprueba el
 * jefe de laboratorio) y la autorización del laboratorista demo para el método de ejemplo.
 * Los certificados son ficticios y llevan "DEMO" en su número. Devuelve false si ya existían.
 */
async function seedMetrology(methodId: string): Promise<boolean> {
  const jefe = await new Session('jefe').login('jefe.laboratorio@demo.atylab.local', DEMO_PASSWORD);
  const found = await jefe.call('GET', '/equipment?q=PRE-DEMO-01');
  if ((found.data ?? []).length) return false;
  const enc = await new Session('equipos').login(
    'encargado.equipos@demo.atylab.local',
    DEMO_PASSWORD,
  );
  const items: [string, string, string, string, boolean][] = [
    ['PRE-DEMO-01', 'Prensa de compresión (demo)', 'Prensa', '0 a 2000 kN', true],
    ['PIE-DEMO-01', 'Pie de metro digital (demo)', 'Instrumento dimensional', '0 a 300 mm', true],
    ['BAL-DEMO-01', 'Balanza de precisión (demo)', 'Balanza', '0 a 6200 g', false],
  ];
  for (const [code, name, category, measuringRange, calibrate] of items) {
    const e = await enc.call('POST', '/equipment', {
      code,
      name,
      category,
      measuringRange,
      location: 'Sala de ensayos (demo)',
      requiresCalibration: true,
      calibrationIntervalDays: 365,
      maintenanceIntervalDays: 180,
      acceptanceCriteria: 'Criterio ilustrativo de demostración; lo define el laboratorio.',
    });
    // La balanza queda sin calibración aprobada para mostrar un equipo "no apto".
    if (!calibrate) continue;
    const cal = await enc.call('POST', `/equipment/${e.id}/calibrations`, {
      certificateNumber: `DEMO-CAL-${code}`,
      provider: 'Laboratorio de calibración (demo)',
      calibratedAt: iso(-30),
      result: 'CONFORME',
      evaluation: 'Certificado ficticio de demostración.',
    });
    await jefe.call('POST', `/calibrations/${cal.id}/approve`, { version: cal.version });
  }
  const people = await jefe.call('GET', '/personnel');
  const labUser = (people as unknown as Json[]).find((u) => u.fullName === 'Demo Laboratorista');
  if (labUser) {
    const auths = await jefe.call('GET', `/personnel/authorizations?userId=${labUser.id}`);
    if (
      !(auths as unknown as Json[]).some((a) => a.method.id === methodId && a.status !== 'REVOCADA')
    )
      await jefe.call('POST', '/personnel/authorizations', {
        userId: labUser.id,
        methodId,
        basis: 'Autorización de demostración: formación interna y ensayos supervisados ficticios.',
        authorizedAt: iso(-60),
      });
    await jefe.call('POST', '/personnel/trainings', {
      userId: labUser.id,
      title: 'Inducción al laboratorio (demo)',
      provider: 'ATYLAB (demo)',
      completedAt: iso(-90),
      hours: '8',
    });
  }
  return true;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
