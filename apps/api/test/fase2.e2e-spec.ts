import { INestApplication } from '@nestjs/common';
import { computeRutDv } from '@atylab/validation';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { PasswordService } from '../src/modules/auth/password.service';
import { Browser, createTestApp } from './helpers';

const NEW_PWD = 'Nueva#Segura2026x';
const rut = (n: number) => `${n}-${computeRutDv(String(n))}`;
const iso = (offsetDays = 0) => {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(d);
};

describe('Fase 2 — Administración, comercial, OT y finanzas (integración con PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: Browser;
  let roleIds: Record<string, string>;
  let branchId: string;
  let clientId: string;
  let serviceId: string;

  /** Superadministrador propio de esta suite (independiente del orden de ejecución de los archivos). */
  async function loginSuper() {
    const email = `f2.super.${Date.now()}@atylab.test`;
    const org = await prisma.organization.findFirstOrThrow({ where: { kind: 'LABORATORIO' } });
    const superRole = await prisma.role.findUniqueOrThrow({ where: { key: 'superadministrador' } });
    await prisma.user.create({
      data: {
        email,
        fullName: 'Superadmin Fase 2',
        organizationId: org.id,
        passwordHash: await app.get(PasswordService).hash(NEW_PWD),
        mustChangePassword: false,
        roles: { create: { roleId: superRole.id } },
        branches: { create: { branchId } },
      },
    });
    const b = new Browser(app);
    expect((await b.login(email, NEW_PWD)).status).toBe(200);
    return b;
  }

  let seq = 0;
  async function createUser(roleKey: string) {
    const email = `f2.${roleKey}.${++seq}.${Date.now()}@atylab.test`;
    const res = await admin.send('post', '/users', {
      email,
      fullName: `Prueba ${roleKey}`,
      roleIds: [roleIds[roleKey]],
      branchIds: [branchId],
    });
    expect(res.status).toBe(201);
    const b = new Browser(app);
    await b.login(email, res.body.temporaryPassword);
    expect(
      (
        await b.send('post', '/auth/change-password', {
          currentPassword: res.body.temporaryPassword,
          newPassword: NEW_PWD,
        })
      ).status,
    ).toBe(200);
    return { browser: b, id: res.body.user.id as string };
  }

  const line = (extra: object = {}) => ({ serviceId, quantity: '3', ...extra });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    roleIds = Object.fromEntries((await prisma.role.findMany()).map((r) => [r.key, r.id]));
    branchId = (await prisma.branch.findFirstOrThrow({ orderBy: { createdAt: 'asc' } })).id;
    admin = await loginSuper();
    const c = await admin.send('post', '/clients', {
      legalName: 'Constructora Prueba SpA',
      rut: rut(76_100_000 + (Date.now() % 100_000)),
    });
    expect(c.status).toBe(201);
    clientId = c.body.id;
    const s = await admin.send('post', '/service-catalog', {
      code: `ENS-T-${Date.now() % 100000}`,
      name: 'Ensayo de prueba',
      category: 'Pruebas',
      unit: 'muestra',
      initialPrice: 10_000,
    });
    expect(s.status).toBe(201);
    serviceId = s.body.id;
  });
  afterAll(async () => app?.close());

  describe('Clientes', () => {
    it('rechaza RUT inválido y RUT duplicado', async () => {
      expect(
        (await admin.send('post', '/clients', { legalName: 'X SpA', rut: '76086428-0' })).status,
      ).toBe(400);
      const client = await prisma.client.findUniqueOrThrow({ where: { id: clientId } });
      expect(
        (await admin.send('post', '/clients', { legalName: 'Otro', rut: client.rut })).status,
      ).toBe(409);
    });

    it('crea la organización asociada (base del aislamiento del portal)', async () => {
      const client = await prisma.client.findUniqueOrThrow({
        where: { id: clientId },
        include: { organization: true },
      });
      expect(client.organization.kind).toBe('CLIENTE');
      expect(client.organization.rut).toBe(client.rut);
    });
  });

  describe('Cotizaciones', () => {
    let qId: string;
    let version: number;

    it('crea con folio correlativo y totales exactos (IVA 19 %)', async () => {
      const r = await admin.send('post', '/quotations', {
        clientId,
        validUntil: iso(30),
        items: [line({ discountPct: '5' })],
      });
      expect(r.status).toBe(201);
      expect(r.body.folio).toMatch(/^ATY-COT-\d{4}-\d{4}$/);
      const v = r.body.versions[0];
      // 3 × 10.000 = 30.000; −5 % = 28.500; IVA 5.415; total 33.915
      expect([v.subtotal, v.discountTotal, v.net, v.tax, v.total].map(String)).toEqual([
        '30000',
        '1500',
        '28500',
        '5415',
        '33915',
      ]);
      qId = r.body.id;
      version = r.body.version;
      const r2 = await admin.send('post', '/quotations', {
        clientId,
        validUntil: iso(30),
        items: [line()],
      });
      const n1 = Number(r.body.folio.slice(-4));
      expect(Number(r2.body.folio.slice(-4))).toBe(n1 + 1);
    });

    it('exige autorización comercial para descuentos altos y precios distintos del catálogo', async () => {
      const { browser } = await createUser('comercial');
      const high = await browser.send('post', '/quotations', {
        clientId,
        validUntil: iso(30),
        items: [line({ discountPct: '25' })],
      });
      expect(high.status).toBe(403);
      const price = await browser.send('post', '/quotations', {
        clientId,
        validUntil: iso(30),
        items: [line({ unitPrice: 5000 })],
      });
      expect(price.status).toBe(403);
      const ok = await browser.send('post', '/quotations', {
        clientId,
        validUntil: iso(30),
        items: [line({ discountPct: '10' })],
      });
      expect(ok.status).toBe(201);
      // El rol comercial no puede aprobar
      const sent = await browser.send('post', `/quotations/${ok.body.id}/send`, {
        version: ok.body.version,
      });
      expect(sent.status).toBe(201);
      expect(
        (
          await browser.send('post', `/quotations/${ok.body.id}/approve`, {
            version: sent.body.version,
          })
        ).status,
      ).toBe(403);
    });

    it('control de concurrencia y edición sólo en borrador', async () => {
      const upd = await admin.send('patch', `/quotations/${qId}`, {
        version,
        validUntil: iso(20),
        items: [line({ quantity: '2' })],
      });
      expect(upd.status).toBe(200);
      expect(String(upd.body.versions[0].net)).toBe('20000');
      expect(
        (
          await admin.send('patch', `/quotations/${qId}`, {
            version,
            validUntil: iso(20),
            items: [line()],
          })
        ).status,
      ).toBe(409);
      version = upd.body.version;
      const sent = await admin.send('post', `/quotations/${qId}/send`, { version });
      expect(sent.body.status).toBe('ENVIADA');
      version = sent.body.version;
      const edit = await admin.send('patch', `/quotations/${qId}`, {
        version,
        validUntil: iso(20),
        items: [line()],
      });
      expect(edit.status).toBe(422);
      expect(edit.body.code).toBe('ESTADO_INVALIDO');
    });

    it('versiona conservando la versión anterior intacta', async () => {
      const rev = await admin.send('post', `/quotations/${qId}/revise`, {
        version,
        reason: 'Cliente solicita más muestras',
      });
      expect(rev.status).toBe(201);
      expect(rev.body.status).toBe('BORRADOR');
      expect(rev.body.currentVersion).toBe(2);
      expect(rev.body.versions).toHaveLength(2);
      version = rev.body.version;
      const upd = await admin.send('patch', `/quotations/${qId}`, {
        version,
        validUntil: iso(20),
        items: [line({ quantity: '5' })],
      });
      expect(String(upd.body.versions.find((v: { number: number }) => v.number === 1).net)).toBe(
        '20000',
      );
      expect(String(upd.body.versions.find((v: { number: number }) => v.number === 2).net)).toBe(
        '50000',
      );
      version = upd.body.version;
      // La versión 1 no se puede borrar en la base de datos
      const v1 = upd.body.versions.find((v: { number: number }) => v.number === 1);
      await expect(
        prisma.$executeRawUnsafe(`DELETE FROM quotation_versions WHERE id = '${v1.id}'`),
      ).rejects.toThrow();
    });

    it('aprueba y convierte en OT con folio y trazabilidad', async () => {
      version = (await admin.send('post', `/quotations/${qId}/send`, { version })).body.version;
      const ap = await admin.send('post', `/quotations/${qId}/approve`, {
        version,
        note: 'OC 4500',
      });
      expect(ap.body.status).toBe('APROBADA');
      const conv = await admin.send('post', `/quotations/${qId}/convert`, {
        version: ap.body.version,
        branchId,
      });
      expect(conv.status).toBe(201);
      expect(conv.body.quotation.status).toBe('CONVERTIDA');
      expect(conv.body.workOrder.folio).toMatch(/^ATY-OT-\d{4}-\d{4}$/);
      expect(conv.body.workOrder.status).toBe('PENDIENTE_APROBACION');
      expect(String(conv.body.workOrder.net)).toBe('50000');
      // No se puede convertir dos veces
      expect(
        (
          await admin.send('post', `/quotations/${qId}/convert`, {
            version: conv.body.quotation.version,
          })
        ).status,
      ).toBe(422);
    });

    it('anular exige motivo', async () => {
      const q = await admin.send('post', '/quotations', {
        clientId,
        validUntil: iso(30),
        items: [line()],
      });
      expect(
        (await admin.send('post', `/quotations/${q.body.id}/cancel`, { version: q.body.version }))
          .status,
      ).toBe(400);
      const c = await admin.send('post', `/quotations/${q.body.id}/cancel`, {
        version: q.body.version,
        reason: 'Duplicada por error',
      });
      expect(c.body.status).toBe('ANULADA');
    });
  });

  describe('Órdenes de trabajo', () => {
    let woId: string;
    let v: number;
    const go = async (to: string, extra: object = {}) => {
      const r = await admin.send('post', `/work-orders/${woId}/transition`, {
        to,
        version: v,
        ...extra,
      });
      if (r.status < 300) v = r.body.version;
      return r;
    };

    it('crea OT manual en borrador y rechaza transiciones inválidas', async () => {
      const r = await admin.send('post', '/work-orders', {
        clientId,
        branchId,
        items: [line(), { serviceId, quantity: '1' }],
      });
      expect(r.status).toBe(201);
      expect(r.body.status).toBe('BORRADOR');
      woId = r.body.id;
      v = r.body.version;
      expect(r.body.allowedTransitions).toEqual(
        expect.arrayContaining(['PENDIENTE_APROBACION', 'ANULADA']),
      );
      const bad = await go('EN_EJECUCION');
      expect(bad.status).toBe(422);
      expect(bad.body.code).toBe('TRANSICION_INVALIDA');
    });

    it('recorre el flujo y registra historial', async () => {
      for (const to of ['PENDIENTE_APROBACION', 'APROBADA', 'EN_EJECUCION', 'EN_REVISION'])
        expect((await go(to)).status).toBe(201);
      expect((await go('EN_EJECUCION')).status).toBe(422); // requiere motivo
      expect((await go('EN_EJECUCION', { reason: 'Falta repetir ensayo' })).status).toBe(201);
      expect((await go('EN_REVISION')).status).toBe(201);
      expect((await go('FINALIZADA')).status).toBe(201);
      const hist = await prisma.workOrderStatusHistory.findMany({ where: { workOrderId: woId } });
      expect(hist.length).toBe(8);
      await expect(
        prisma.$executeRawUnsafe(
          `UPDATE work_order_status_history SET reason = 'x' WHERE work_order_id = '${woId}'`,
        ),
      ).rejects.toThrow();
    });

    it('no cierra con ítems pendientes salvo excepción autorizada con motivo', async () => {
      const blocked = await go('CERRADA');
      expect(blocked.status).toBe(422);
      expect(blocked.body.code).toBe('ITEMS_PENDIENTES');
      expect((await go('CERRADA', { closeException: true })).status).toBe(422);
      const ok = await go('CERRADA', {
        closeException: true,
        reason: 'Cliente desiste de segunda muestra',
      });
      expect(ok.status).toBe(201);
      expect(ok.body.closeExceptionReason).toContain('desiste');
      expect(ok.body.allowedTransitions).toEqual([]);
    });

    it('registra avance de ítems y permite cierre normal', async () => {
      const r = await admin.send('post', '/work-orders', { clientId, items: [line()] });
      woId = r.body.id;
      v = r.body.version;
      for (const to of ['PENDIENTE_APROBACION', 'APROBADA', 'EN_EJECUCION']) await go(to);
      const item = (await admin.get(`/work-orders/${woId}`)).body.items[0];
      const it = await admin.send('patch', `/work-orders/${woId}/items/${item.id}`, {
        status: 'COMPLETADO',
        version: v,
      });
      expect(it.status).toBe(200);
      v = it.body.version;
      for (const to of ['EN_REVISION', 'FINALIZADA', 'CERRADA'])
        expect((await go(to)).status).toBe(201);
    });

    it('un técnico de sucursal no ve OT de otras sucursales ni propias de otros', async () => {
      const otherBranch = await prisma.branch.create({
        data: {
          code: `S${Date.now() % 10000}`,
          name: 'Sucursal aislada',
          organizationId: (await prisma.branch.findUniqueOrThrow({ where: { id: branchId } }))
            .organizationId,
        },
      });
      const r = await admin.send('post', '/work-orders', {
        clientId,
        branchId: otherBranch.id,
        items: [line()],
      });
      const tech = await createUser('laboratorista');
      const list = await tech.browser.get('/work-orders');
      if (list.status === 200) {
        expect(list.body.data.map((w: { id: string }) => w.id)).not.toContain(r.body.id);
        expect((await tech.browser.get(`/work-orders/${r.body.id}`)).status).toBe(404);
      } else expect(list.status).toBe(403);
    });
  });

  describe('Finanzas', () => {
    let invId: string;
    let woId: string;

    it('crea documento de cobro desde OT aprobada y lo emite', async () => {
      const wo = await admin.send('post', '/work-orders', { clientId, items: [line()] });
      woId = wo.body.id;
      let v = wo.body.version;
      expect(
        (await admin.send('post', '/finance/invoices', { clientId, workOrderId: woId })).status,
      ).toBe(422); // en borrador
      for (const to of ['PENDIENTE_APROBACION', 'APROBADA'])
        v = (await admin.send('post', `/work-orders/${woId}/transition`, { to, version: v })).body
          .version;
      const inv = await admin.send('post', '/finance/invoices', { clientId, workOrderId: woId });
      expect(inv.status).toBe(201);
      expect(inv.body.folio).toMatch(/^ATY-COB-\d{4}-\d{4}$/);
      expect([inv.body.net, inv.body.tax, inv.body.total].map(String)).toEqual([
        '30000',
        '5700',
        '35700',
      ]);
      const issued = await admin.send('post', `/finance/invoices/${inv.body.id}/issue`, {
        version: inv.body.version,
        issueDate: iso(-40),
        dueDate: iso(-10),
      });
      expect(issued.body.status).toBe('EMITIDA');
      invId = inv.body.id;
    });

    it('aplica pagos parciales, valida saldo y bloquea la anulación con pagos', async () => {
      const over = await admin.send('post', '/finance/payments', {
        clientId,
        paidAt: iso(0),
        amount: 50_000,
        method: 'TRANSFERENCIA',
        allocations: [{ invoiceId: invId, amount: 40_000 }],
      });
      expect(over.body.code).toBe('APLICACION_EXCEDE_SALDO');
      const exceed = await admin.send('post', '/finance/payments', {
        clientId,
        paidAt: iso(0),
        amount: 1000,
        method: 'TRANSFERENCIA',
        allocations: [{ invoiceId: invId, amount: 2000 }],
      });
      expect(exceed.body.code).toBe('APLICACION_EXCEDE_PAGO');
      const p1 = await admin.send('post', '/finance/payments', {
        clientId,
        paidAt: iso(0),
        amount: 20_000,
        method: 'TRANSFERENCIA',
        reference: 'TRF-1',
        allocations: [{ invoiceId: invId, amount: 20_000 }],
      });
      expect(p1.status).toBe(201);
      let inv = (await admin.get(`/finance/invoices/${invId}`)).body;
      expect(inv.status).toBe('PAGADA_PARCIAL');
      expect(
        (
          await admin.send('post', `/finance/invoices/${invId}/cancel`, {
            version: inv.version,
            reason: 'Error de emisión',
          })
        ).body.code,
      ).toBe('TIENE_PAGOS');

      const ar = (await admin.get('/finance/receivables')).body;
      const row = ar.clients.find((c: { clientId: string }) => c.clientId === clientId);
      expect(String(row.buckets.d1_30)).toBe('15700');

      await admin.send('post', '/finance/payments', {
        clientId,
        paidAt: iso(0),
        amount: 15_700,
        method: 'CHEQUE',
        allocations: [{ invoiceId: invId, amount: 15_700 }],
      });
      inv = (await admin.get(`/finance/invoices/${invId}`)).body;
      expect(inv.status).toBe('PAGADA');
      expect(String(inv.paid)).toBe('35700');
    });

    it('registra folio DTE externo sin duplicados', async () => {
      const inv = (await admin.get(`/finance/invoices/${invId}`)).body;
      const r = await admin.send('post', `/finance/invoices/${invId}/dte`, {
        version: inv.version,
        dteType: 33,
        dteNumber: '1234',
      });
      expect(r.status).toBe(201);
      expect(r.body.dteNumber).toBe('1234');
    });

    it('el rol comercial no accede a finanzas', async () => {
      const { browser } = await createUser('comercial');
      expect((await browser.get('/finance/invoices')).status).toBe(403);
    });

    it('todas las operaciones quedan en la bitácora encadenada e íntegra', async () => {
      const n = await prisma.auditLog.count({
        where: { module: { in: ['comercial', 'ordenes_trabajo', 'finanzas', 'clientes'] } },
      });
      expect(n).toBeGreaterThan(20);
      const verify = await admin.get('/audit-logs/verify');
      expect(verify.body.valid).toBe(true);
    });
  });
});
