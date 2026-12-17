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

  async upload(path: string, name: string, content: Buffer, fields: Record<string, string>) {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    form.append('file', new Blob([new Uint8Array(content)], { type: 'application/pdf' }), name);
    const res = await fetch(`${API}${path}`, {
      method: 'POST',
      headers: {
        cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
        'x-csrf-token': this.cookies.get('atylab_csrf') ?? '',
      },
      body: form,
    });
    this.store(res);
    const text = await res.text();
    if (!res.ok) throw new Error(`${this.name} POST ${path} → ${res.status}: ${text}`);
    return JSON.parse(text) as Json;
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

/** Una sola sesión por usuario: el inicio de sesión tiene límite de intentos por minuto. */
const sessions = new Map<string, Promise<Session>>();
function as(email: string, password = DEMO_PASSWORD) {
  if (!sessions.has(email))
    sessions.set(email, new Session(email.split('@')[0]!).login(email, password));
  return sessions.get(email)!;
}

async function main() {
  // Por defecto usa el superadministrador demo creado por seed-demo.ts.
  const adminEmail = process.env.DEMO_ADMIN_EMAIL ?? 'admin@demo.atylab.local';
  const adminPassword = process.env.DEMO_ADMIN_PASSWORD ?? DEMO_PASSWORD;

  const admin = await as(adminEmail, adminPassword);
  const methods = await admin.call('GET', '/test-methods?q=DEMO-COMP');
  const existing = (methods.data ?? []).find((m: Json) => m.code === 'DEMO-COMP');
  if (existing) {
    // Instalaciones anteriores a la Fase 4: completa equipos y autorizaciones si faltan.
    const added = await seedMetrology(existing.id as string);
    const docs = await seedReportsAndDocuments(admin);
    const quality = await seedQuality();
    const portal = await seedPortal(admin);
    console.log(
      added || docs || quality || portal
        ? 'Contenido de demostración de fases nuevas cargado.'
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
  const jefe = await as('jefe.laboratorio@demo.atylab.local');
  await jefe.call('POST', `/test-methods/${method.id}/versions/${draft.id}/publish`);

  // Muestras y ensayos en distintos estados
  const assignees = await jefe.call('GET', '/test-runs/assignees');
  const labUser = (assignees as unknown as Json[]).find((u) => u.fullName === 'Demo Laboratorista');
  if (!labUser) throw new Error('No se encontró el usuario demo laboratorista');
  const lab = await as('laboratorista@demo.atylab.local');
  await seedMetrology(method.id);
  const equipment = await jefe.call('GET', '/equipment?q=DEMO&apto=true');
  const equipmentIds = (equipment.data as Json[]).map((e) => e.id as string);
  const rev = await as('revisor.tecnico@demo.atylab.local');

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
  await seedReportsAndDocuments(admin);
  await seedQuality();
  await seedPortal(admin);
  console.log('Contenido de demostración cargado.');
}

/**
 * Equipos ficticios con calibraciones aprobadas (registra el encargado de equipos, aprueba el
 * jefe de laboratorio) y la autorización del laboratorista demo para el método de ejemplo.
 * Los certificados son ficticios y llevan "DEMO" en su número. Devuelve false si ya existían.
 */
async function seedMetrology(methodId: string): Promise<boolean> {
  const jefe = await as('jefe.laboratorio@demo.atylab.local');
  const found = await jefe.call('GET', '/equipment?q=PRE-DEMO-01');
  if ((found.data ?? []).length) return false;
  const enc = await as('encargado.equipos@demo.atylab.local');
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

/** PDF mínimo de demostración para la gestión documental (texto ficticio). */
async function demoPdf(title: string): Promise<Buffer> {
  const { default: PDFDocument } = await import('pdfkit');
  const doc = new PDFDocument({ size: 'A4' });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((r) => doc.on('end', () => r(Buffer.concat(chunks))));
  doc.fontSize(16).text(title);
  doc
    .moveDown()
    .fontSize(11)
    .text('Documento de demostración. No corresponde a un procedimiento vigente de ATYLAB.');
  doc.end();
  return done;
}

/**
 * Informe emitido (prepara el jefe de laboratorio, emite el aprobador de informes) y un
 * documento controlado con su primera versión aprobada. Devuelve false si ya existían.
 */
async function seedReportsAndDocuments(admin: Session): Promise<boolean> {
  const jefe = await as('jefe.laboratorio@demo.atylab.local');
  const existing = await jefe.call('GET', '/reports?pageSize=1');
  if ((existing.data ?? []).length) return false;
  const settings = (await admin.call('GET', '/settings')) as unknown as Json[];
  if (!settings.some((s) => s.key === 'organizacion'))
    await admin.call('PUT', '/settings/organizacion', {
      value: {
        legalName: 'ATYLAB Laboratorio (demo)',
        tradeName: 'ATYLAB (demo)',
        rut: '',
        address: '',
        commune: '',
        city: 'Santiago',
        region: 'Metropolitana',
        phone: '',
        email: '',
        website: '',
      },
      version: 1,
    });
  const wos = (await jefe.call('GET', '/reports/work-orders')) as unknown as Json[];
  if (wos.length) {
    const runs = (await jefe.call(
      'GET',
      `/reports/candidates?workOrderId=${wos[0]!.id}`,
    )) as unknown as Json[];
    const r = await jefe.call('POST', '/reports', {
      workOrderId: wos[0]!.id,
      title: 'Ensayos de compresión de probetas (demo)',
      observations: 'Informe de demostración con datos ficticios.',
      testRunIds: runs.map((x) => x.id),
    });
    const ap = await as('aprobador.informes@demo.atylab.local');
    await ap.call('POST', `/reports/${r.id}/issue`, { version: r.version });
  }
  const cal = await as('encargado.calidad@demo.atylab.local');
  const found = await cal.call('GET', '/documents?q=PG-DEMO-01');
  if (!(found.data ?? []).length) {
    const d = await cal.call('POST', '/documents', {
      code: 'PG-DEMO-01',
      title: 'Control de documentos (demo)',
      type: 'PROCEDIMIENTO',
      area: 'Calidad',
      reviewMonths: 24,
    });
    const v = await cal.upload(
      `/documents/${d.id}/versions`,
      'PG-DEMO-01.pdf',
      await demoPdf('PG-DEMO-01 Control de documentos (demo)'),
      {
        changeSummary: 'Primera emisión (demo)',
      },
    );
    // Aprueba el superadministrador demo (persona distinta de quien la subió)
    await admin.call('POST', `/documents/versions/${v.id}/approve`, { version: v.version });
  }
  return true;
}

/**
 * Registros de calidad ficticios (Fase 7), marcados "(demo)": un riesgo de imparcialidad, una
 * auditoría interna planificada y una no conformidad con su acción correctiva pendiente.
 * Devuelve false si ya existían.
 */
async function seedQuality(): Promise<boolean> {
  const cal = await as('encargado.calidad@demo.atylab.local');
  const risks = (await cal.call('GET', '/quality/risks')) as unknown as Json[];
  if (risks.some((r) => String(r.title).includes('(demo)'))) return false;
  const people = (await cal.call('GET', '/nonconformities/people')) as unknown as Json[];
  const byName = (part: string) => people.find((p) => String(p.fullName).includes(part))?.id;
  const me = (await cal.call('GET', '/auth/me')).id as string;
  const jefe = byName('Jefe') ?? people.find((p) => p.id !== me)?.id;
  await cal.call('POST', '/quality/risks', {
    kind: 'RIESGO',
    category: 'IMPARCIALIDAD',
    title: 'Presión comercial sobre plazos de informes (demo)',
    description:
      'Registro de ejemplo: un cliente relevante podría presionar para acelerar resultados.',
    likelihood: 2,
    impact: 4,
    treatment: 'Ejemplo de tratamiento: separación de funciones comerciales y técnicas.',
    ownerId: me,
    reviewDate: iso(90),
  });
  await cal.call('POST', '/quality/audits', {
    title: 'Auditoría interna de ensayos de hormigón (demo)',
    scope: 'Registro de ejemplo: recepción de muestras, ensayos e informes.',
    criteria: 'ISO/IEC 17025 cláusulas 7.4 a 7.8',
    area: 'Laboratorio',
    plannedDate: iso(30),
    leadAuditorId: me,
    auditeeId: jefe && jefe !== me ? jefe : null,
  });
  const nc = await cal.call('POST', '/nonconformities', {
    source: 'CONTROL_CALIDAD',
    title: 'Registro de temperatura de cámara húmeda incompleto (demo)',
    description: 'Registro de ejemplo con datos ficticios: faltan lecturas de dos días.',
    area: 'Laboratorio',
    detectedAt: iso(-2),
    containment: 'Ejemplo: se revisaron las probetas almacenadas en esos días.',
  });
  if (jefe)
    await cal.call('POST', `/nonconformities/${nc.id}/actions`, {
      description: 'Ejemplo: instalar registrador automático de temperatura.',
      responsibleId: jefe,
      dueDate: iso(20),
    });
  return true;
}

/**
 * Portal de clientes (Fase 8): una cotización enviada al cliente demo y una solicitud de
 * servicio ingresada por su usuario. Devuelve false si ya existían.
 */
async function seedPortal(admin: Session): Promise<boolean> {
  const cli = await as('cliente@demo.atylab.local');
  const mine = await cli.call('GET', '/portal/requests');
  if ((mine.data ?? []).length) return false;
  const found = await admin.call('GET', `/clients?q=${encodeURIComponent('Cordillera (demo)')}`);
  const client = (found.data ?? [])[0];
  if (!client) return false;
  const svc = await admin.call('GET', '/service-catalog?pageSize=5');
  const serviceId = (svc.data ?? [])[0]?.id;
  if (serviceId) {
    const q = await admin.call('POST', '/quotations', {
      clientId: client.id,
      validUntil: iso(30),
      items: [{ serviceId, quantity: '6' }],
      notes: 'Cotización de demostración para el portal de clientes.',
    });
    await admin.call('POST', `/quotations/${q.id}/send`, { version: q.version });
  }
  await cli.call('POST', '/portal/requests', {
    title: 'Ensayos de compresión losa piso 6 (demo)',
    description: 'Solicitud de ejemplo: control de hormigón de la losa del piso 6.',
    sampleEstimate: 6,
    desiredDate: iso(10),
  });
  return true;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
