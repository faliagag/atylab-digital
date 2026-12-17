import { INestApplication } from '@nestjs/common';
import { computeRutDv } from '@atylab/validation';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { PasswordService } from '../src/modules/auth/password.service';
import { Browser, createTestApp } from './helpers';

const PWD = 'Nueva#Segura2026x';
const rut = (n: number) => `${n}-${computeRutDv(String(n))}`;

/** Definición de prueba (física elemental: esfuerzo = fuerza / área). No representa una norma. */
const DEFINITION = {
  inputs: [
    { key: 'carga', label: 'Carga máxima', unit: 'kN', min: '0' },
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
      key: 'esfuerzo',
      label: 'Esfuerzo',
      unit: 'MPa',
      formula: 'carga * 1000 / area',
      decimals: 1,
    },
  ],
};

describe('Fase 3 — Laboratorio: muestras, métodos y ensayos (integración con PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let branchId: string;
  let admin: Browser;
  const users: Record<string, { b: Browser; id: string }> = {};
  let woId: string;
  let typeId: string;
  let methodId: string;
  let sampleId: string;
  let runId: string;

  let n = 0;
  async function user(roleKey: string, opts: { branch?: string } = {}) {
    const email = `f3.${roleKey}.${++n}.${Date.now()}@atylab.test`;
    const org = await prisma.organization.findFirstOrThrow({ where: { kind: 'LABORATORIO' } });
    const role = await prisma.role.findUniqueOrThrow({ where: { key: roleKey } });
    const u = await prisma.user.create({
      data: {
        email,
        fullName: `F3 ${roleKey}`,
        organizationId: org.id,
        passwordHash: await app.get(PasswordService).hash(PWD),
        mustChangePassword: false,
        roles: { create: { roleId: role.id } },
        branches: { create: { branchId: opts.branch ?? branchId } },
      },
    });
    const b = new Browser(app);
    expect((await b.login(email, PWD)).status).toBe(200);
    return { b, id: u.id };
  }
  const run = async (b: Browser) => (await b.get(`/test-runs/${runId}`)).body;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    // Las autorizaciones por competencia (Fase 4) se prueban en fase4.e2e-spec.ts.
    await prisma.systemSetting.upsert({
      where: { key: 'laboratorio' },
      create: { key: 'laboratorio', value: { exigirAutorizacionPersonal: false } },
      update: { value: { exigirAutorizacionPersonal: false } },
    });
    branchId = (await prisma.branch.findFirstOrThrow({ orderBy: { createdAt: 'asc' } })).id;
    const sa = await user('superadministrador');
    admin = sa.b;
    users.jefe = await user('jefe_laboratorio');
    users.lab = await user('laboratorista');
    users.rev = await user('revisor_tecnico');
    const c = await admin.send('post', '/clients', {
      legalName: 'Cliente Fase 3 SpA',
      rut: rut(77_200_000 + (Date.now() % 100_000)),
    });
    const s = await admin.send('post', '/service-catalog', {
      code: `F3-${Date.now() % 100000}`,
      name: 'Servicio F3',
      category: 'Pruebas',
      unit: 'muestra',
      initialPrice: 5000,
    });
    const wo = await admin.send('post', '/work-orders', {
      clientId: c.body.id,
      branchId,
      items: [{ serviceId: s.body.id, quantity: '2' }],
    });
    woId = wo.body.id;
    let v = wo.body.version;
    for (const to of ['PENDIENTE_APROBACION', 'APROBADA'])
      v = (await admin.send('post', `/work-orders/${woId}/transition`, { to, version: v })).body
        .version;
  });
  afterAll(async () => {
    await prisma?.systemSetting.deleteMany({ where: { key: 'laboratorio' } });
    await app?.close();
  });

  describe('Configuración técnica', () => {
    it('tipos de muestra sólo los administra el laboratorio', async () => {
      expect(
        (
          await users.lab.b.send('post', '/sample-types', {
            code: 'X-1',
            name: 'No',
            material: 'No',
          })
        ).status,
      ).toBe(403);
      const t = await users.jefe.b.send('post', '/sample-types', {
        code: `PROB-${n}`,
        name: 'Probeta de prueba',
        material: 'Material de prueba',
      });
      expect(t.status).toBe(201);
      typeId = t.body.id;
    });

    it('valida la definición del método y la previsualización calcula con decimales exactos', async () => {
      const m = await users.jefe.b.send('post', '/test-methods', {
        code: `MET-${n}`,
        name: 'Método de prueba',
        area: 'Pruebas',
        normReference: 'Procedimiento interno de prueba',
      });
      expect(m.status).toBe(201);
      methodId = m.body.id;
      const bad = await users.jefe.b.send('post', `/test-methods/${methodId}/draft`, {
        definition: {
          ...DEFINITION,
          outputs: [{ key: 'x', label: 'x', formula: 'carga + desconocido', decimals: 1 }],
        },
      });
      expect(bad.status).toBe(422);
      expect(bad.body.code).toBe('DEFINICION_INVALIDA');
      expect(bad.body.details[0]).toContain('desconocido');
      const pv = await users.jefe.b.send('post', '/test-methods/preview', {
        definition: DEFINITION,
        inputs: { carga: '450.5', diametro: '150' },
      });
      expect(pv.status).toBe(201);
      expect(pv.body.results).toEqual({ area: '17671.5', esfuerzo: '25.5' });
    });

    it('publicar requiere un aprobador distinto del redactor; la versión publicada queda congelada', async () => {
      const d = await users.jefe.b.send('post', `/test-methods/${methodId}/draft`, {
        definition: DEFINITION,
      });
      expect(d.status).toBe(201);
      expect(
        (await users.jefe.b.send('post', `/test-methods/${methodId}/versions/${d.body.id}/publish`))
          .status,
      ).toBe(403);
      const p = await admin.send('post', `/test-methods/${methodId}/versions/${d.body.id}/publish`);
      expect(p.status).toBe(201);
      expect(p.body.status).toBe('VIGENTE');
      await expect(
        prisma.$executeRawUnsafe(
          `UPDATE test_method_versions SET definition = '{}' WHERE id = '${d.body.id}'`,
        ),
      ).rejects.toThrow(/publicada/);
      // Un nuevo borrador exige motivo
      expect(
        (
          await users.jefe.b.send('post', `/test-methods/${methodId}/draft`, {
            definition: DEFINITION,
          })
        ).body.code,
      ).toBe('MOTIVO_REQUERIDO');
    });
  });

  describe('Recepción y cadena de custodia', () => {
    it('recibe la muestra con código correlativo y crea los ensayos con la versión vigente', async () => {
      const bad = await users.lab.b.send('post', '/samples', {
        workOrderId: woId,
        sampleTypeId: typeId,
        description: 'Probeta 1',
        quantity: '1',
        unit: 'probeta',
        condition: 'NO_ADECUADA',
      });
      expect(bad.body.code).toBe('OBSERVACION_REQUERIDA');
      const r = await users.lab.b.send('post', '/samples', {
        workOrderId: woId,
        sampleTypeId: typeId,
        description: 'Probeta 1',
        clientReference: 'Eje 4, losa piso 2',
        quantity: '1',
        unit: 'probeta',
        condition: 'ADECUADA',
        storageLocation: 'Cámara húmeda A',
        methodIds: [methodId],
      });
      expect(r.status).toBe(201);
      expect(r.body.code).toMatch(/^ATY-M-\d{4}-\d{5}$/);
      expect(r.body.events.map((e: { type: string }) => e.type)).toEqual(['RECEPCION']);
      expect(r.body.testRuns).toHaveLength(1);
      expect(r.body.testRuns[0].code).toMatch(/^ATY-E-\d{4}-\d{5}$/);
      expect(r.body.testRuns[0].methodVersion.number).toBe(1);
      sampleId = r.body.id;
      runId = r.body.testRuns[0].id;
    });

    it('registra traslados (con ubicación) y la custodia es inmutable', async () => {
      const s = (await users.lab.b.get(`/samples/${sampleId}`)).body;
      expect(
        (
          await users.lab.b.send('post', `/samples/${sampleId}/events`, {
            type: 'TRASLADO',
            version: s.version,
          })
        ).body.code,
      ).toBe('UBICACION_REQUERIDA');
      const t = await users.lab.b.send('post', `/samples/${sampleId}/events`, {
        type: 'TRASLADO',
        location: 'Sala de ensayos',
        version: s.version,
      });
      expect(t.status).toBe(201);
      expect(t.body.storageLocation).toBe('Sala de ensayos');
      await expect(
        prisma.$executeRawUnsafe(`DELETE FROM sample_events WHERE sample_id = '${sampleId}'`),
      ).rejects.toThrow();
      await expect(
        prisma.$executeRawUnsafe(`DELETE FROM samples WHERE id = '${sampleId}'`),
      ).rejects.toThrow();
    });

    it('un laboratorista de otra sucursal no ve la muestra', async () => {
      const other = await prisma.branch.create({
        data: {
          code: `F3${Date.now() % 10000}`,
          name: 'Sucursal F3',
          organizationId: (await prisma.branch.findUniqueOrThrow({ where: { id: branchId } }))
            .organizationId,
        },
      });
      const outsider = await user('laboratorista', { branch: other.id });
      expect((await outsider.b.get(`/samples/${sampleId}`)).status).toBe(404);
      expect(
        (await outsider.b.get('/samples')).body.data.map((s: { id: string }) => s.id),
      ).not.toContain(sampleId);
    });
  });

  describe('Ejecución y revisión de ensayos', () => {
    it('el laboratorista sólo ve ensayos asignados a él', async () => {
      expect((await users.lab.b.get(`/test-runs/${runId}`)).status).toBe(404);
      const r = await run(users.jefe.b);
      const a = await users.jefe.b.send('post', `/test-runs/${runId}/assign`, {
        assignedToId: users.lab.id,
        version: r.version,
      });
      expect(a.status).toBe(201);
      expect(
        (await users.lab.b.get('/test-runs?mine=true')).body.data.map((x: { id: string }) => x.id),
      ).toContain(runId);
    });

    it('guarda datos parciales, inicia la muestra y registra con cálculo trazable', async () => {
      let r = await run(users.lab.b);
      const draft = await users.lab.b.send('put', `/test-runs/${runId}/data`, {
        inputs: { carga: '450.5' },
        version: r.version,
      });
      expect(draft.status).toBe(200);
      expect(draft.body.status).toBe('EN_PROCESO');
      expect(draft.body.sample.status).toBe('EN_ENSAYO');
      expect(
        (
          await users.lab.b.send('put', `/test-runs/${runId}/data`, {
            inputs: { carga: '450,5' },
            version: draft.body.version,
          })
        ).body.code,
      ).toBe('DATO_INVALIDO');
      const incomplete = await users.lab.b.send('put', `/test-runs/${runId}/data`, {
        inputs: { carga: '450.5' },
        submit: true,
        version: draft.body.version,
      });
      expect(incomplete.body.code).toBe('CALCULO_INVALIDO');
      expect(incomplete.body.message).toContain('Diámetro');
      r = await run(users.lab.b);
      const ok = await users.lab.b.send('put', `/test-runs/${runId}/data`, {
        inputs: { carga: '450.5', diametro: '150' },
        conditions: '21 °C',
        submit: true,
        version: r.version,
      });
      expect(ok.status).toBe(200);
      expect(ok.body.status).toBe('REGISTRADO');
      expect(ok.body.performedBy.id).toBe(users.lab.id);
      const res = Object.fromEntries(
        ok.body.results.map((x: { key: string; value: string }) => [x.key, x.value]),
      );
      expect(res.esfuerzo).toBe('25.5');
      expect(ok.body.trace[1].raw).toMatch(/^25\.49/);
      // Registrado: ya no se edita
      expect(
        (
          await users.lab.b.send('put', `/test-runs/${runId}/data`, {
            inputs: { carga: '1' },
            version: ok.body.version,
          })
        ).body.code,
      ).toBe('ESTADO_INVALIDO');
    });

    it('el revisor devuelve con observaciones y luego aprueba; el ejecutor no puede aprobar', async () => {
      let r = await run(users.rev.b);
      expect(
        (await users.lab.b.send('post', `/test-runs/${runId}/approve`, { version: r.version }))
          .status,
      ).toBe(403);
      const rej = await users.rev.b.send('post', `/test-runs/${runId}/reject`, {
        reason: 'Verificar diámetro medido',
        version: r.version,
      });
      expect(rej.body.status).toBe('RECHAZADO');
      r = await run(users.lab.b);
      const again = await users.lab.b.send('put', `/test-runs/${runId}/data`, {
        inputs: { carga: '450.5', diametro: '150.2' },
        submit: true,
        version: r.version,
      });
      expect(again.body.status).toBe('REGISTRADO');
      const ap = await users.rev.b.send('post', `/test-runs/${runId}/approve`, {
        note: 'Conforme',
        version: again.body.version,
      });
      expect(ap.status).toBe(201);
      expect(ap.body.status).toBe('APROBADO');
      expect(ap.body.reviewedBy.id).toBe(users.rev.id);
      const s = (await users.lab.b.get(`/samples/${sampleId}`)).body;
      expect(s.status).toBe('ENSAYADA');
      expect(s.events.map((e: { type: string }) => e.type)).toEqual([
        'RECEPCION',
        'TRASLADO',
        'INICIO_ENSAYO',
        'FIN_ENSAYO',
      ]);
    });

    it('un ensayo aprobado es inmutable en la base de datos', async () => {
      await expect(
        prisma.$executeRawUnsafe(
          `UPDATE test_results SET value = 99 WHERE test_run_id = '${runId}'`,
        ),
      ).rejects.toThrow(/aprobado/);
      await expect(
        prisma.$executeRawUnsafe(`UPDATE test_runs SET inputs = '{}' WHERE id = '${runId}'`),
      ).rejects.toThrow(/aprobado/);
      await expect(
        prisma.$executeRawUnsafe(`DELETE FROM test_runs WHERE id = '${runId}'`),
      ).rejects.toThrow();
    });

    it('quien ejecuta no puede aprobar su propio ensayo aunque tenga el permiso', async () => {
      const s = (await admin.get(`/samples/${sampleId}`)).body;
      const added = await admin.send('post', `/samples/${sampleId}/tests`, {
        methodIds: [methodId],
        version: s.version,
      });
      const own = added.body.testRuns.find((t: { status: string }) => t.status === 'PENDIENTE');
      const rec = await admin.send('put', `/test-runs/${own.id}/data`, {
        inputs: { carga: '100', diametro: '100' },
        submit: true,
        version: own.version,
      });
      expect(
        (await admin.send('post', `/test-runs/${own.id}/approve`, { version: rec.body.version }))
          .status,
      ).toBe(403);
      expect(
        (
          await admin.send('post', `/test-runs/${own.id}/cancel`, {
            reason: 'Ensayo agregado por error',
            version: rec.body.version,
          })
        ).body.status,
      ).toBe('ANULADO');
    });

    it('la corrección de un aprobado crea un ensayo nuevo y conserva el original', async () => {
      const r = await run(users.jefe.b);
      expect(
        (
          await users.lab.b.send('post', `/test-runs/${runId}/correct`, {
            reason: 'Error de transcripción',
            version: r.version,
          })
        ).status,
      ).toBe(403);
      const c = await users.jefe.b.send('post', `/test-runs/${runId}/correct`, {
        reason: 'Error de transcripción',
        version: r.version,
      });
      expect(c.status).toBe(201);
      expect(c.body.supersedes.id).toBe(runId);
      expect(c.body.status).toBe('PENDIENTE');
      expect(c.body.inputs).toEqual({ carga: '450.5', diametro: '150.2' });
      expect((await run(users.jefe.b)).status).toBe('APROBADO');
      expect(
        (
          await users.jefe.b.send('post', `/test-runs/${runId}/correct`, {
            reason: 'Otra vez',
            version: r.version,
          })
        ).body.code,
      ).toBe('YA_CORREGIDO');
      const s = (await admin.get(`/samples/${sampleId}`)).body;
      expect(s.status).toBe('EN_ENSAYO');
      expect(
        (
          await admin.send('post', `/samples/${sampleId}/cancel`, {
            reason: 'Recepción duplicada',
            version: s.version,
          })
        ).body.code,
      ).toBe('TIENE_RESULTADOS');
    });

    it('resultados vigentes: el aprobado sigue publicado mientras su corrección no se apruebe', async () => {
      const res = await users.rev.b.get(`/test-results?sampleId=${sampleId}`);
      expect(res.status).toBe(200);
      const list = res.body;
      const ids = list.data.map((r: { id: string }) => r.id);
      expect(ids).toContain(runId);
      const mine = list.data.find((r: { id: string }) => r.id === runId);
      expect(mine.results.every((x: { reported: boolean }) => x.reported)).toBe(true);
      expect(mine.reviewedBy.id).toBe(users.rev.id);
      const corr = (await admin.get(`/test-runs?sampleId=${sampleId}&status=PENDIENTE`)).body;
      expect(corr.data).toHaveLength(1);
      expect(ids).not.toContain(corr.data[0].id);
    });

    it('la lista de asignables sólo incluye usuarios que pueden registrar resultados', async () => {
      const a = await users.jefe.b.get('/test-runs/assignees');
      expect(a.status).toBe(200);
      const ids = a.body.map((u: { id: string }) => u.id);
      expect(ids).toContain(users.lab.id);
      expect((await users.lab.b.get('/test-runs/assignees')).status).toBe(403);
    });

    it('la bitácora sigue íntegra', async () => {
      expect((await admin.get('/audit-logs/verify')).body.valid).toBe(true);
    });
  });
});
