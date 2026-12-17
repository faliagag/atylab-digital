import { INestApplication } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { computeRutDv } from '@atylab/validation';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { PasswordService } from '../src/modules/auth/password.service';
import { SignaturesService } from '../src/modules/signatures/signatures.service';
import { Browser, createTestApp } from './helpers';

const PWD = 'Nueva#Segura2026x';
const rut = (n: number) => `${n}-${computeRutDv(String(n))}`;
const today = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());
const inDays = (n: number) => {
  const d = new Date(`${today()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const DEFINITION = {
  inputs: [{ key: 'masa', label: 'Masa', unit: 'g', min: '0' }],
  outputs: [{ key: 'doble', label: 'Doble', unit: 'g', formula: 'masa * 2', decimals: 1 }],
};

describe('Fase 8 — Portal de clientes (integración con PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let branchId: string;
  let admin: Browser;
  const u: Record<string, { b: Browser; id: string }> = {};
  const clients: Record<string, { id: string; organizationId: string }> = {};
  let woId: string;
  let reportId: string;
  let sentQuote: { id: string; version: number };
  let draftQuoteId: string;
  let otherQuoteId: string;

  let n = 0;
  async function user(roleKey: string, orgId?: string) {
    const email = `f8.${roleKey}.${++n}.${Date.now()}@atylab.test`;
    const org = orgId
      ? { id: orgId }
      : await prisma.organization.findFirstOrThrow({ where: { kind: 'LABORATORIO' } });
    const role = await prisma.role.findUniqueOrThrow({ where: { key: roleKey } });
    const usr = await prisma.user.create({
      data: {
        email,
        fullName: `F8 ${roleKey} ${n}`,
        type: orgId ? 'CLIENTE' : 'INTERNO',
        organizationId: org.id,
        passwordHash: await app.get(PasswordService).hash(PWD),
        mustChangePassword: false,
        roles: { create: { roleId: role.id } },
        ...(orgId ? {} : { branches: { create: { branchId } } }),
      },
    });
    const b = new Browser(app);
    expect((await b.login(email, PWD)).status).toBe(200);
    return { b, id: usr.id };
  }

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await prisma.systemSetting.upsert({
      where: { key: 'laboratorio' },
      create: { key: 'laboratorio', value: { exigirAutorizacionPersonal: false } },
      update: { value: { exigirAutorizacionPersonal: false } },
    });
    branchId = (await prisma.branch.findFirstOrThrow({ orderBy: { createdAt: 'asc' } })).id;
    admin = (await user('superadministrador')).b;
    u.jefe = await user('jefe_laboratorio');
    u.lab = await user('laboratorista');
    u.rev = await user('revisor_tecnico');
    u.aprob = await user('aprobador_informes');
    u.com = await user('comercial');
    u.cal = await user('encargado_calidad');

    for (const [k, base] of [
      ['a', 77_700_000],
      ['b', 77_800_000],
    ] as const) {
      const c = await admin.send('post', '/clients', {
        legalName: `Cliente Portal ${k.toUpperCase()} SpA`,
        rut: rut(base + (Date.now() % 100_000)),
      });
      expect(c.status).toBe(201);
      clients[k] = { id: c.body.id, organizationId: c.body.organizationId };
    }
    u.cliA = await user('cliente', clients.a!.organizationId);
    u.cliB = await user('cliente', clients.b!.organizationId);

    const s = await admin.send('post', '/service-catalog', {
      code: `F8-${Date.now() % 100000}`,
      name: 'Servicio F8',
      category: 'Pruebas',
      unit: 'muestra',
      initialPrice: 10000,
    });
    // Cotizaciones: una enviada y una en borrador para A; una enviada para B
    const qa = await admin.send('post', '/quotations', {
      clientId: clients.a!.id,
      validUntil: inDays(30),
      items: [{ serviceId: s.body.id, quantity: '2' }],
    });
    const sent = await admin.send('post', `/quotations/${qa.body.id}/send`, {
      version: qa.body.version,
    });
    sentQuote = { id: qa.body.id, version: sent.body.version };
    draftQuoteId = (
      await admin.send('post', '/quotations', {
        clientId: clients.a!.id,
        validUntil: inDays(30),
        items: [{ serviceId: s.body.id, quantity: '1' }],
      })
    ).body.id;
    const qb = await admin.send('post', '/quotations', {
      clientId: clients.b!.id,
      validUntil: inDays(30),
      items: [{ serviceId: s.body.id, quantity: '1' }],
    });
    otherQuoteId = qb.body.id;

    // OT con un ensayo aprobado y su informe emitido para A
    const m = await u.jefe!.b.send('post', '/test-methods', {
      code: `F8M-${n}${Date.now() % 1000}`,
      name: 'Método F8',
      area: 'Pruebas',
    });
    const d = await u.jefe!.b.send('post', `/test-methods/${m.body.id}/draft`, {
      definition: DEFINITION,
    });
    await admin.send('post', `/test-methods/${m.body.id}/versions/${d.body.id}/publish`);
    const t = await u.jefe!.b.send('post', '/sample-types', {
      code: `F8T-${n}${Date.now() % 1000}`,
      name: 'Tipo F8',
      material: 'Prueba',
    });
    const wo = await admin.send('post', '/work-orders', {
      clientId: clients.a!.id,
      branchId,
      items: [{ serviceId: s.body.id, quantity: '1' }],
    });
    woId = wo.body.id;
    let v = wo.body.version;
    for (const to of ['PENDIENTE_APROBACION', 'APROBADA'])
      v = (await admin.send('post', `/work-orders/${woId}/transition`, { to, version: v })).body
        .version;
    const sample = await u.lab!.b.send('post', '/samples', {
      workOrderId: woId,
      sampleTypeId: t.body.id,
      description: 'Muestra F8',
      clientReference: 'REF-CLIENTE-1',
      quantity: '1',
      unit: 'unidad',
      condition: 'ADECUADA',
      methodIds: [m.body.id],
    });
    const runId = sample.body.testRuns[0].id;
    let r = (await u.jefe!.b.get(`/test-runs/${runId}`)).body;
    r = (
      await u.jefe!.b.send('post', `/test-runs/${runId}/assign`, {
        assignedToId: u.lab!.id,
        version: r.version,
      })
    ).body;
    r = (
      await u.lab!.b.send('put', `/test-runs/${runId}/data`, {
        inputs: { masa: '10.5' },
        submit: true,
        version: r.version,
      })
    ).body;
    await u.rev!.b.send('post', `/test-runs/${runId}/approve`, { version: r.version });
    const rep = await u.jefe!.b.send('post', '/reports', {
      workOrderId: woId,
      title: 'Informe F8',
      testRunIds: [runId],
    });
    expect(rep.body).toMatchObject({ status: 'BORRADOR' });
    reportId = rep.body.id;
    const iss = await u.aprob!.b.send('post', `/reports/${reportId}/issue`, {
      version: rep.body.version,
    });
    expect(iss.body).toMatchObject({ status: 'EMITIDO' });
  });
  afterAll(async () => {
    await prisma?.systemSetting.deleteMany({ where: { key: 'laboratorio' } });
    await app?.close();
  });

  describe('Acceso', () => {
    it('el portal es sólo para usuarios de clientes y éstos no entran a la API interna', async () => {
      expect((await admin.get('/portal/summary')).status).toBe(403);
      expect((await u.cliA!.b.get('/service-requests')).status).toBe(403);
      expect((await u.cliA!.b.get('/quotations')).status).toBe(403);
      expect((await u.cliA!.b.get(`/reports/${reportId}/pdf`)).status).toBe(403);
      const s = await u.cliA!.b.get('/portal/summary');
      expect(s.status).toBe(200);
      expect(s.body).toMatchObject({ quotationsPending: 1, workOrdersActive: 1, reportsIssued: 1 });
      expect(s.body.client.legalName).toBe('Cliente Portal A SpA');
    });

    it('un cliente inactivo pierde el acceso', async () => {
      await prisma.client.update({ where: { id: clients.b!.id }, data: { status: 'INACTIVO' } });
      expect((await u.cliB!.b.get('/portal/summary')).status).toBe(403);
      await prisma.client.update({ where: { id: clients.b!.id }, data: { status: 'ACTIVO' } });
      expect((await u.cliB!.b.get('/portal/summary')).body.reportsIssued).toBe(0);
    });
  });

  describe('Cotizaciones', () => {
    it('sólo ve las enviadas de su organización', async () => {
      const list = await u.cliA!.b.get('/portal/quotations');
      const ids = list.body.data.map((q: { id: string }) => q.id);
      expect(ids).toContain(sentQuote.id);
      expect(ids).not.toContain(draftQuoteId);
      expect(ids).not.toContain(otherQuoteId);
      expect((await u.cliA!.b.get(`/portal/quotations/${draftQuoteId}`)).status).toBe(404);
      expect((await u.cliB!.b.get(`/portal/quotations/${sentQuote.id}`)).status).toBe(404);
      const d = await u.cliA!.b.get(`/portal/quotations/${sentQuote.id}`);
      expect(String(d.body.current.total)).toBe('23800');
      expect(d.body.current.items).toHaveLength(1);
    });

    it('el cliente la acepta y queda registrado quién y cuándo', async () => {
      expect(
        (
          await u.cliB!.b.send('post', `/portal/quotations/${sentQuote.id}/approve`, {
            version: sentQuote.version,
          })
        ).status,
      ).toBe(404);
      const ok = await u.cliA!.b.send('post', `/portal/quotations/${sentQuote.id}/approve`, {
        version: sentQuote.version,
        note: 'Aceptada por el cliente',
      });
      expect(ok.status).toBe(201);
      expect(ok.body.status).toBe('APROBADA');
      const q = await prisma.quotation.findUniqueOrThrow({ where: { id: sentQuote.id } });
      expect(q.decidedById).toBe(u.cliA!.id);
      const again = await u.cliA!.b.send('post', `/portal/quotations/${sentQuote.id}/reject`, {
        version: q.version,
        reason: 'Cambio de opinión',
      });
      expect(again.body.code).toBe('ESTADO_INVALIDO');
    });
  });

  describe('Órdenes e informes', () => {
    it('muestra el avance de muestras y ensayos sin datos ni resultados', async () => {
      const list = await u.cliA!.b.get('/portal/work-orders');
      expect(list.body.data.map((w: { id: string }) => w.id)).toContain(woId);
      expect((await u.cliB!.b.get(`/portal/work-orders/${woId}`)).status).toBe(404);
      const wo = await u.cliA!.b.get(`/portal/work-orders/${woId}`);
      expect(wo.body.samples[0].clientReference).toBe('REF-CLIENTE-1');
      expect(wo.body.samples[0].testRuns[0]).toEqual({
        code: expect.any(String),
        method: expect.stringContaining('Método F8'),
        progress: 'TERMINADO',
      });
      const raw = JSON.stringify(wo.body);
      expect(raw).not.toMatch(/masa|10\.5|"inputs"|"results"/);
      expect(wo.body.reports.map((r: { id: string }) => r.id)).toContain(reportId);
    });

    it('descarga el PDF oficial vigente y la descarga queda en la bitácora', async () => {
      expect((await u.cliB!.b.getRaw(`/portal/reports/${reportId}/pdf`)).status).toBe(404);
      const r = await u.cliA!.b.getRaw(`/portal/reports/${reportId}/pdf`);
      expect(r.status).toBe(200);
      const official = await app.get(SignaturesService).official(reportId);
      const sha = createHash('sha256')
        .update(r.body as Buffer)
        .digest('hex');
      expect(sha).toBe(official.sha256);
      expect(
        await prisma.auditLog.count({
          where: { entityId: reportId, action: 'descargar_portal', userId: u.cliA!.id },
        }),
      ).toBe(1);
    });

    it('no ve informes en borrador', async () => {
      const draft = await u.jefe!.b.send('post', `/reports/${reportId}/revise`, {
        version: (await u.jefe!.b.get(`/reports/${reportId}`)).body.version,
        reason: 'Corrección de carátula',
      });
      expect(draft.status).toBe(201);
      const list = await u.cliA!.b.get('/portal/reports');
      const ids = list.body.data.map((x: { id: string }) => x.id);
      expect(ids).toContain(reportId);
      expect(ids).not.toContain(draft.body.id);
      expect((await u.cliA!.b.getRaw(`/portal/reports/${draft.body.id}/pdf`)).status).toBe(404);
    });
  });

  describe('Solicitudes de servicio', () => {
    let reqId: string;
    it('el cliente la ingresa y sólo él la ve', async () => {
      const bad = await u.cliA!.b.send('post', '/portal/requests', {
        title: 'Ensayos',
        description: 'corto',
      });
      expect(bad.status).toBe(400);
      const past = await u.cliA!.b.send('post', '/portal/requests', {
        title: 'Ensayos de hormigón',
        description: 'Compresión de probetas cilíndricas de la losa del piso 2.',
        desiredDate: inDays(-1),
      });
      expect(past.body.code).toBe('FECHA_INVALIDA');
      const r = await u.cliA!.b.send('post', '/portal/requests', {
        title: 'Ensayos de hormigón',
        description: 'Compresión de probetas cilíndricas de la losa del piso 2.',
        sampleEstimate: 6,
        desiredDate: inDays(5),
      });
      expect(r.status).toBe(201);
      expect(r.body.code).toMatch(/^ATY-SOL-\d{4}-\d{4}$/);
      expect(r.body.status).toBe('RECIBIDA');
      reqId = r.body.id;
      expect((await u.cliB!.b.get(`/portal/requests/${reqId}`)).status).toBe(404);
      expect((await u.cliB!.b.get('/portal/requests')).body.data).toHaveLength(0);
    });

    it('el laboratorio la revisa y la acepta vinculando una cotización del mismo cliente', async () => {
      const inbox = await u.com!.b.get('/service-requests?status=RECIBIDA');
      expect(inbox.body.data.map((x: { id: string }) => x.id)).toContain(reqId);
      let r = (await u.com!.b.get(`/service-requests/${reqId}`)).body;
      r = (await u.com!.b.send('post', `/service-requests/${reqId}/review`, { version: r.version }))
        .body;
      expect(r.status).toBe('EN_REVISION');
      const wrong = await u.com!.b.send('post', `/service-requests/${reqId}/accept`, {
        version: r.version,
        quotationId: otherQuoteId,
      });
      expect(wrong.body.code).toBe('COTIZACION_INVALIDA');
      const ok = await u.com!.b.send('post', `/service-requests/${reqId}/accept`, {
        version: r.version,
        quotationId: draftQuoteId,
        note: 'Le enviaremos la cotización.',
      });
      expect(ok.body.status).toBe('ACEPTADA');
      const cancel = await u.cliA!.b.send('post', `/portal/requests/${reqId}/cancel`, {
        version: ok.body.version,
        reason: 'Ya no la necesito',
      });
      expect(cancel.body.code).toBe('ESTADO_INVALIDO');
    });

    it('el cliente retira una solicitud pendiente; la base protege las resueltas', async () => {
      const r = await u.cliA!.b.send('post', '/portal/requests', {
        title: 'Densidad in situ',
        description: 'Control de compactación en la plataforma de acceso.',
      });
      const c = await u.cliA!.b.send('post', `/portal/requests/${r.body.id}/cancel`, {
        version: r.body.version,
        reason: 'Se postergó la obra',
      });
      expect(c.body.status).toBe('ANULADA');
      await expect(
        prisma.serviceRequest.update({ where: { id: reqId }, data: { responseNote: 'x' } }),
      ).rejects.toThrow(/cerrado/);
      await expect(prisma.serviceRequest.delete({ where: { id: reqId } })).rejects.toThrow();
    });
  });

  describe('Quejas desde el portal', () => {
    it('quedan en Calidad con el canal portal y el informe del cliente', async () => {
      const foreign = await u.cliB!.b.send('post', '/portal/complaints', {
        description: 'Queja sobre un informe que no es mío.',
        reportId,
      });
      expect(foreign.body.code).toBe('INFORME_INVALIDO');
      const q = await u.cliA!.b.send('post', '/portal/complaints', {
        description: 'El informe indica una dirección de obra incorrecta.',
        reportId,
      });
      expect(q.status).toBe(201);
      const internal = await u.cal!.b.get(`/quality/complaints/${q.body.id}`);
      expect(internal.body).toMatchObject({
        channel: 'Portal de clientes',
        client: { id: clients.a!.id },
        report: { id: reportId },
      });
      const mine = await u.cliA!.b.get('/portal/complaints');
      expect(mine.body[0]).toMatchObject({ code: q.body.code, response: null });
      expect((await u.cliB!.b.get('/portal/complaints')).body).toHaveLength(0);
    });
  });
});
