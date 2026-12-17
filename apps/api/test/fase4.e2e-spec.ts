import { INestApplication } from '@nestjs/common';
import { computeRutDv } from '@atylab/validation';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { PasswordService } from '../src/modules/auth/password.service';
import { addDays, chileToday } from '../src/modules/equipment/fitness';
import { Browser, createTestApp } from './helpers';

const PWD = 'Nueva#Segura2026x';
const rut = (n: number) => `${n}-${computeRutDv(String(n))}`;
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const today = chileToday();

/** Definición de prueba (no representa una norma). */
const DEFINITION = {
  inputs: [{ key: 'masa', label: 'Masa', unit: 'g', min: '0' }],
  outputs: [
    { key: 'doble', label: 'Doble de la masa', unit: 'g', formula: 'masa * 2', decimals: 1 },
  ],
};

describe('Fase 4 — Equipos, calibraciones y competencias (integración con PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let branchId: string;
  let admin: Browser;
  const users: Record<string, { b: Browser; id: string }> = {};
  let methodId: string;
  let runId: string;
  let balanza: { id: string; version: number };
  let calId: string;

  let n = 0;
  async function user(roleKey: string) {
    const email = `f4.${roleKey}.${++n}.${Date.now()}@atylab.test`;
    const org = await prisma.organization.findFirstOrThrow({ where: { kind: 'LABORATORIO' } });
    const role = await prisma.role.findUniqueOrThrow({ where: { key: roleKey } });
    const u = await prisma.user.create({
      data: {
        email,
        fullName: `F4 ${roleKey} ${n}`,
        organizationId: org.id,
        passwordHash: await app.get(PasswordService).hash(PWD),
        mustChangePassword: false,
        roles: { create: { roleId: role.id } },
        branches: { create: { branchId } },
      },
    });
    const b = new Browser(app);
    expect((await b.login(email, PWD)).status).toBe(200);
    return { b, id: u.id };
  }
  const equipment = async (id: string) => (await users.jefe.b.get(`/equipment/${id}`)).body;
  const run = async () => (await users.jefe.b.get(`/test-runs/${runId}`)).body;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await prisma.systemSetting.deleteMany({ where: { key: 'laboratorio' } });
    branchId = (await prisma.branch.findFirstOrThrow({ orderBy: { createdAt: 'asc' } })).id;
    admin = (await user('superadministrador')).b;
    users.jefe = await user('jefe_laboratorio');
    users.eq = await user('encargado_equipos');
    users.eq2 = await user('encargado_equipos');
    users.lab = await user('laboratorista');
    users.lab2 = await user('laboratorista');
    users.rev = await user('revisor_tecnico');

    // Método vigente, OT aprobada, muestra con un ensayo
    const m = await users.jefe.b.send('post', '/test-methods', {
      code: `F4M-${n}`,
      name: 'Método F4',
      area: 'Pruebas',
    });
    methodId = m.body.id;
    const d = await users.jefe.b.send('post', `/test-methods/${methodId}/draft`, {
      definition: DEFINITION,
    });
    expect(
      (await admin.send('post', `/test-methods/${methodId}/versions/${d.body.id}/publish`)).status,
    ).toBe(201);
    const t = await users.jefe.b.send('post', '/sample-types', {
      code: `F4T-${n}`,
      name: 'Tipo F4',
      material: 'Prueba',
    });
    const c = await admin.send('post', '/clients', {
      legalName: 'Cliente Fase 4 SpA',
      rut: rut(77_400_000 + (Date.now() % 100_000)),
    });
    const s = await admin.send('post', '/service-catalog', {
      code: `F4-${Date.now() % 100000}`,
      name: 'Servicio F4',
      category: 'Pruebas',
      unit: 'muestra',
      initialPrice: 5000,
    });
    const wo = await admin.send('post', '/work-orders', {
      clientId: c.body.id,
      branchId,
      items: [{ serviceId: s.body.id, quantity: '1' }],
    });
    let v = wo.body.version;
    for (const to of ['PENDIENTE_APROBACION', 'APROBADA'])
      v = (await admin.send('post', `/work-orders/${wo.body.id}/transition`, { to, version: v }))
        .body.version;
    const sample = await users.lab.b.send('post', '/samples', {
      workOrderId: wo.body.id,
      sampleTypeId: t.body.id,
      description: 'Muestra F4',
      quantity: '1',
      unit: 'unidad',
      condition: 'ADECUADA',
      methodIds: [methodId],
    });
    expect(sample.status).toBe(201);
    runId = sample.body.testRuns[0].id;
  });
  afterAll(async () => app?.close());

  describe('Inventario de equipos', () => {
    it('sólo quien administra equipos los registra; el código es único', async () => {
      const body = {
        code: `BAL-${n}`,
        name: 'Balanza analítica',
        category: 'Balanza',
        brand: 'Marca X',
        serialNumber: 'SN-123',
        branchId,
        responsibleId: users.eq.id,
        calibrationIntervalDays: 365,
      };
      expect((await users.lab.b.send('post', '/equipment', body)).status).toBe(403);
      const r = await users.eq.b.send('post', '/equipment', body);
      expect(r.status).toBe(201);
      balanza = r.body;
      expect((await users.eq.b.send('post', '/equipment', body)).body.code).toBe(
        'CODIGO_DUPLICADO',
      );
      const e = await equipment(balanza.id);
      expect(e.fitness.apto).toBe(false);
      expect(e.fitness.motivos).toEqual(['Sin calibración aprobada']);
      expect((await users.lab.b.get('/equipment')).status).toBe(200);
    });

    it('verificación intermedia exige intervalo', async () => {
      const r = await users.eq.b.send('post', '/equipment', {
        code: `TER-${n}`,
        name: 'Termómetro',
        category: 'Termómetro',
        requiresCalibration: false,
        requiresVerification: true,
      });
      expect(r.body.code).toBe('INTERVALO_REQUERIDO');
    });
  });

  describe('Calibraciones', () => {
    it('una calibración registrada no habilita el equipo hasta que otra persona la aprueba', async () => {
      const bad = await users.eq.b.send('post', `/equipment/${balanza.id}/calibrations`, {
        certificateNumber: 'C-1',
        provider: 'Laboratorio de calibración',
        calibratedAt: ymd(addDays(today, 1)),
        result: 'CONFORME',
      });
      expect(bad.body.code).toBe('FECHA_INVALIDA');
      const c = await users.eq.b.send('post', `/equipment/${balanza.id}/calibrations`, {
        certificateNumber: 'C-2026-001',
        provider: 'Laboratorio de calibración acreditado',
        calibratedAt: ymd(addDays(today, -10)),
        result: 'CONFORME',
        evaluation: 'Error dentro del criterio de aceptación',
      });
      expect(c.status).toBe(201);
      expect(c.body.status).toBe('REGISTRADA');
      // Vencimiento calculado con el intervalo del equipo (365 días)
      expect(c.body.dueAt.slice(0, 10)).toBe(ymd(addDays(today, 355)));
      calId = c.body.id;
      expect((await equipment(balanza.id)).fitness.apto).toBe(false);
      const pending = await users.eq2.b.send('get', '/calibrations/pending');
      expect(pending.body.map((x: { id: string }) => x.id)).toContain(calId);
      expect(
        (await users.eq.b.send('post', `/calibrations/${calId}/approve`, { version: 1 })).status,
      ).toBe(403);
      const ok = await users.eq2.b.send('post', `/calibrations/${calId}/approve`, { version: 1 });
      expect(ok.status).toBe(201);
      expect(ok.body.status).toBe('APROBADA');
      const e = await equipment(balanza.id);
      expect(e.fitness.apto).toBe(true);
      balanza.version = e.version;
    });

    it('una calibración aprobada es inmutable', async () => {
      await expect(
        prisma.$executeRawUnsafe(
          `UPDATE equipment_calibrations SET result = 'NO_CONFORME' WHERE id = '${calId}'`,
        ),
      ).rejects.toThrow(/no se puede modificar/);
      await expect(
        prisma.$executeRawUnsafe(`DELETE FROM equipment_calibrations WHERE id = '${calId}'`),
      ).rejects.toThrow(/no se eliminan/);
      expect(
        (
          await users.jefe.b.send('post', `/calibrations/${calId}/cancel`, {
            reason: 'Error de carga',
            version: 2,
          })
        ).body.code,
      ).toBe('ESTADO_INVALIDO');
    });

    it('una calibración no conforme aprobada deja el equipo fuera de servicio', async () => {
      const r = await users.eq.b.send('post', '/equipment', {
        code: `PRE-${n}`,
        name: 'Prensa',
        category: 'Prensa',
      });
      const c = await users.eq.b.send('post', `/equipment/${r.body.id}/calibrations`, {
        certificateNumber: 'C-NC',
        provider: 'Proveedor',
        calibratedAt: ymd(addDays(today, -1)),
        dueAt: ymd(addDays(today, 200)),
        result: 'NO_CONFORME',
      });
      await users.jefe.b.send('post', `/calibrations/${c.body.id}/approve`, { version: 1 });
      const e = await equipment(r.body.id);
      expect(e.status).toBe('FUERA_DE_SERVICIO');
      expect(e.fitness.motivos).toContain('Equipo fuera de servicio');
    });

    it('lista vencimientos: una calibración vencida aparece como vencida', async () => {
      const r = await users.eq.b.send('post', '/equipment', {
        code: `HOR-${n}`,
        name: 'Horno',
        category: 'Horno',
      });
      const c = await users.eq.b.send('post', `/equipment/${r.body.id}/calibrations`, {
        certificateNumber: 'C-OLD',
        provider: 'Proveedor',
        calibratedAt: ymd(addDays(today, -400)),
        dueAt: ymd(addDays(today, -35)),
        result: 'CONFORME',
      });
      await users.jefe.b.send('post', `/calibrations/${c.body.id}/approve`, { version: 1 });
      const due = (await users.jefe.b.get('/equipment/due?days=30')).body;
      const item = due.find((x: { equipmentId: string }) => x.equipmentId === r.body.id);
      expect(item).toMatchObject({ kind: 'CALIBRACION', overdue: true });
      expect((await equipment(r.body.id)).fitness.motivos[0]).toMatch(/^Calibración vencida el/);
      const noApto = (await users.jefe.b.get('/equipment?apto=false&pageSize=100')).body.data.map(
        (x: { id: string }) => x.id,
      );
      expect(noApto).toContain(r.body.id);
      expect(noApto).not.toContain(balanza.id);
    });
  });

  describe('Verificaciones y mantenimiento', () => {
    it('son registros inmutables; una verificación no conforme saca de servicio', async () => {
      const r = await users.eq.b.send('post', '/equipment', {
        code: `TER2-${n}`,
        name: 'Termómetro digital',
        category: 'Termómetro',
        requiresCalibration: false,
        requiresVerification: true,
        verificationIntervalDays: 90,
      });
      const v = await users.eq.b.send('post', `/equipment/${r.body.id}/verifications`, {
        performedAt: ymd(today),
        result: 'CONFORME',
        details: 'Comparado con termómetro patrón; diferencia dentro del criterio',
      });
      expect(v.status).toBe(201);
      expect(v.body.nextDueAt.slice(0, 10)).toBe(ymd(addDays(today, 90)));
      expect((await equipment(r.body.id)).fitness.apto).toBe(true);
      await expect(
        prisma.$executeRawUnsafe(`DELETE FROM equipment_verifications WHERE id = '${v.body.id}'`),
      ).rejects.toThrow();
      const m = await users.eq.b.send('post', `/equipment/${r.body.id}/maintenances`, {
        type: 'PREVENTIVA',
        performedAt: ymd(today),
        performedBy: 'Servicio técnico',
        description: 'Limpieza y revisión general',
      });
      expect(m.status).toBe(201);
      await expect(
        prisma.$executeRawUnsafe(
          `UPDATE equipment_maintenances SET description = 'x' WHERE id = '${m.body.id}'`,
        ),
      ).rejects.toThrow();
      await users.eq.b.send('post', `/equipment/${r.body.id}/verifications`, {
        performedAt: ymd(today),
        result: 'NO_CONFORME',
        details: 'Diferencia fuera del criterio de aceptación',
      });
      expect((await equipment(r.body.id)).status).toBe('FUERA_DE_SERVICIO');
    });

    it('cambio de estado con motivo; un equipo dado de baja no vuelve', async () => {
      const r = await users.eq.b.send('post', '/equipment', {
        code: `OLD-${n}`,
        name: 'Equipo antiguo',
        category: 'Otro',
        requiresCalibration: false,
      });
      const b = await users.eq.b.send('post', `/equipment/${r.body.id}/status`, {
        status: 'DADO_DE_BAJA',
        reason: 'Reemplazado por equipo nuevo',
        version: r.body.version,
      });
      expect(b.body.status).toBe('DADO_DE_BAJA');
      expect(
        (
          await users.eq.b.send('post', `/equipment/${r.body.id}/status`, {
            status: 'OPERATIVO',
            reason: 'Intento de reactivar',
            version: b.body.version,
          })
        ).body.code,
      ).toBe('ESTADO_INVALIDO');
      await expect(
        prisma.$executeRawUnsafe(`DELETE FROM equipment WHERE id = '${r.body.id}'`),
      ).rejects.toThrow();
    });
  });

  describe('Competencias y autorizaciones', () => {
    it('sin autorización vigente no se puede asignar un ensayo', async () => {
      const a = await users.jefe.b.send('post', `/test-runs/${runId}/assign`, {
        assignedToId: users.lab.id,
        version: (await run()).version,
      });
      expect(a.body.code).toBe('SIN_AUTORIZACION');
      const opts = (await users.jefe.b.get(`/test-runs/assignees?methodId=${methodId}`)).body;
      expect(opts.find((u: { id: string }) => u.id === users.lab.id).authorized).toBe(false);
    });

    it('la autorización la otorga otra persona con permiso, con evidencia', async () => {
      const body = {
        userId: users.lab.id,
        methodId,
        basis: 'Capacitación interna y 3 ensayos supervisados con resultados concordantes',
      };
      expect((await users.lab2.b.send('post', '/personnel/authorizations', body)).status).toBe(403);
      expect(
        (
          await users.jefe.b.send('post', '/personnel/authorizations', {
            ...body,
            userId: users.jefe.id,
          })
        ).status,
      ).toBe(403);
      const g = await users.jefe.b.send('post', '/personnel/authorizations', body);
      expect(g.status).toBe(201);
      expect(g.body.status).toBe('VIGENTE');
      expect((await users.jefe.b.send('post', '/personnel/authorizations', body)).body.code).toBe(
        'AUTORIZACION_EXISTENTE',
      );
      const m = (await users.jefe.b.get('/personnel/matrix')).body;
      expect(m.people.find((p: { id: string }) => p.id === users.lab.id).cells[methodId]).toBe(
        'VIGENTE',
      );
      const t = await users.jefe.b.send('post', '/personnel/trainings', {
        userId: users.lab.id,
        title: 'Inducción en el método F4',
        completedAt: ymd(today),
        hours: '4.5',
      });
      expect(t.status).toBe(201);
      const p = (await users.jefe.b.get(`/personnel/${users.lab.id}`)).body;
      expect(p.authorizations).toHaveLength(1);
      expect(p.trainings[0].hours).toBe('4.5');
    });

    it('con autorización se asigna; el registro exige equipos aptos y deja trazabilidad', async () => {
      const a = await users.jefe.b.send('post', `/test-runs/${runId}/assign`, {
        assignedToId: users.lab.id,
        version: (await run()).version,
      });
      expect(a.status).toBe(201);
      const prensa = await prisma.equipment.findFirstOrThrow({ where: { code: `PRE-${n}` } });
      const bad = await users.lab.b.send('put', `/test-runs/${runId}/data`, {
        inputs: { masa: '12.5' },
        equipmentIds: [prensa.id],
        submit: true,
        version: a.body.version,
      });
      expect(bad.body.code).toBe('EQUIPO_NO_APTO');
      expect(bad.body.message).toContain('fuera de servicio');
      const ok = await users.lab.b.send('put', `/test-runs/${runId}/data`, {
        inputs: { masa: '12.5' },
        equipmentIds: [balanza.id],
        submit: true,
        version: a.body.version,
      });
      expect(ok.status).toBe(200);
      expect(ok.body.status).toBe('REGISTRADO');
      expect(ok.body.equipmentUsed).toHaveLength(1);
      expect(ok.body.equipmentUsed[0].calibration.certificateNumber).toBe('C-2026-001');
      const ap = await users.rev.b.send('post', `/test-runs/${runId}/approve`, {
        version: ok.body.version,
      });
      expect(ap.status).toBe(201);
      await expect(
        prisma.$executeRawUnsafe(`DELETE FROM test_run_equipment WHERE test_run_id = '${runId}'`),
      ).rejects.toThrow(/aprobado/);
      const e = await equipment(balanza.id);
      expect(e.usage.map((u: { testRun: { id: string } }) => u.testRun.id)).toContain(runId);
    });

    it('suspender, reactivar y revocar con motivo; revocada es definitiva', async () => {
      const auth = (await users.jefe.b.get(`/personnel/authorizations?userId=${users.lab.id}`))
        .body[0];
      const s = await users.jefe.b.send('post', `/personnel/authorizations/${auth.id}/suspend`, {
        reason: 'Resultado fuera de control en ensayo de aptitud',
        version: auth.version,
      });
      expect(s.body.status).toBe('SUSPENDIDA');
      const opts = (await users.jefe.b.get(`/test-runs/assignees?methodId=${methodId}`)).body;
      expect(opts.find((u: { id: string }) => u.id === users.lab.id).authorized).toBe(false);
      const r = await users.jefe.b.send('post', `/personnel/authorizations/${auth.id}/reactivate`, {
        reason: 'Reentrenamiento completado',
        version: s.body.version,
      });
      expect(r.body.status).toBe('VIGENTE');
      const v = await users.jefe.b.send('post', `/personnel/authorizations/${auth.id}/revoke`, {
        reason: 'Cambio de funciones',
        version: r.body.version,
      });
      expect(v.body.status).toBe('REVOCADA');
      await expect(
        prisma.$executeRawUnsafe(
          `UPDATE personnel_authorizations SET status = 'VIGENTE' WHERE id = '${auth.id}'`,
        ),
      ).rejects.toThrow();
    });
  });

  describe('Bitácora', () => {
    it('registra calibraciones, autorizaciones y cambios de estado', async () => {
      const rows = await prisma.auditLog.findMany({
        where: { module: { in: ['equipos', 'calibraciones', 'personal'] } },
        select: { action: true },
      });
      const actions = new Set(rows.map((r) => r.action));
      for (const a of [
        'crear',
        'aprobar',
        'verificar',
        'mantenimiento',
        'dar_de_baja',
        'autorizar',
        'suspender',
        'revocar',
      ])
        expect(actions).toContain(a);
    });
  });
});
