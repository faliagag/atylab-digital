import { INestApplication } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { computeRutDv } from '@atylab/validation';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { StorageService } from '../src/common/storage/storage.service';
import { PasswordService } from '../src/modules/auth/password.service';
import { Browser, createTestApp } from './helpers';

const PWD = 'Nueva#Segura2026x';
const rut = (n: number) => `${n}-${computeRutDv(String(n))}`;
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');

/** Definición de prueba (no representa una norma). */
const DEFINITION = {
  inputs: [{ key: 'masa', label: 'Masa', unit: 'g', min: '0' }],
  outputs: [
    { key: 'doble', label: 'Doble de la masa', unit: 'g', formula: 'masa * 2', decimals: 1 },
  ],
};
/** PDF mínimo válido para las pruebas de carga. */
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

describe('Fase 5 — Informes de ensayo y gestión documental (integración con PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let branchId: string;
  let admin: Browser;
  const users: Record<string, { b: Browser; id: string }> = {};
  let woId: string;
  const runIds: string[] = [];
  let reportId: string;
  let docId: string;

  let n = 0;
  async function user(roleKey: string) {
    const email = `f5.${roleKey}.${++n}.${Date.now()}@atylab.test`;
    const org = await prisma.organization.findFirstOrThrow({ where: { kind: 'LABORATORIO' } });
    const role = await prisma.role.findUniqueOrThrow({ where: { key: roleKey } });
    const u = await prisma.user.create({
      data: {
        email,
        fullName: `F5 ${roleKey} ${n}`,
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
  const report = async (id = reportId) => (await users.jefe.b.get(`/reports/${id}`)).body;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await prisma.systemSetting.upsert({
      where: { key: 'laboratorio' },
      create: { key: 'laboratorio', value: { exigirAutorizacionPersonal: false } },
      update: { value: { exigirAutorizacionPersonal: false } },
    });
    branchId = (await prisma.branch.findFirstOrThrow({ orderBy: { createdAt: 'asc' } })).id;
    admin = (await user('superadministrador')).b;
    users.jefe = await user('jefe_laboratorio');
    users.aprob = await user('aprobador_informes');
    users.lab = await user('laboratorista');
    users.rev = await user('revisor_tecnico');
    users.cal = await user('encargado_calidad');
    users.cal2 = await user('encargado_calidad');

    const m = await users.jefe.b.send('post', '/test-methods', {
      code: `F5M-${n}`,
      name: 'Método F5',
      area: 'Pruebas',
    });
    const d = await users.jefe.b.send('post', `/test-methods/${m.body.id}/draft`, {
      definition: DEFINITION,
    });
    await admin.send('post', `/test-methods/${m.body.id}/versions/${d.body.id}/publish`);
    const t = await users.jefe.b.send('post', '/sample-types', {
      code: `F5T-${n}`,
      name: 'Tipo F5',
      material: 'Prueba',
    });
    const c = await admin.send('post', '/clients', {
      legalName: 'Cliente Fase 5 SpA',
      rut: rut(77_500_000 + (Date.now() % 100_000)),
    });
    const s = await admin.send('post', '/service-catalog', {
      code: `F5-${Date.now() % 100000}`,
      name: 'Servicio F5',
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
    // Dos muestras: una con ensayo aprobado y otra con ensayo sólo registrado
    for (const [i, approve] of [
      [1, true],
      [2, false],
    ] as const) {
      const sample = await users.lab.b.send('post', '/samples', {
        workOrderId: woId,
        sampleTypeId: t.body.id,
        description: `Muestra F5-${i}`,
        quantity: '1',
        unit: 'unidad',
        condition: 'ADECUADA',
        methodIds: [m.body.id],
      });
      const runId = sample.body.testRuns[0].id;
      let r = (await users.jefe.b.get(`/test-runs/${runId}`)).body;
      r = (
        await users.jefe.b.send('post', `/test-runs/${runId}/assign`, {
          assignedToId: users.lab.id,
          version: r.version,
        })
      ).body;
      r = (
        await users.lab.b.send('put', `/test-runs/${runId}/data`, {
          inputs: { masa: `12${i}.25` },
          submit: true,
          version: r.version,
        })
      ).body;
      expect(r.status, JSON.stringify(r)).toBe('REGISTRADO');
      if (approve)
        expect(
          (await users.rev.b.send('post', `/test-runs/${runId}/approve`, { version: r.version }))
            .status,
        ).toBe(201);
      runIds.push(runId);
    }
  });
  afterAll(async () => {
    await prisma?.systemSetting.deleteMany({ where: { key: 'laboratorio' } });
    await app?.close();
  });

  describe('Informes de ensayo', () => {
    it('sólo incluye ensayos aprobados de la OT', async () => {
      const cand = await users.jefe.b.get(`/reports/candidates?workOrderId=${woId}`);
      expect(cand.body.map((x: { id: string }) => x.id)).toEqual([runIds[0]]);
      expect(
        (
          await users.lab.b.send('post', '/reports', {
            workOrderId: woId,
            title: 'Informe F5',
            testRunIds: [runIds[0]],
          })
        ).status,
      ).toBe(403);
      const bad = await users.jefe.b.send('post', '/reports', {
        workOrderId: woId,
        title: 'Informe F5',
        testRunIds: runIds,
      });
      expect(bad.body.code).toBe('ENSAYO_NO_APROBADO');
      const r = await users.jefe.b.send('post', '/reports', {
        workOrderId: woId,
        title: 'Informe de ensayos F5',
        observations: 'Observación general',
        testRunIds: [runIds[0]],
      });
      expect(r.status).toBe(201);
      expect(r.body.code).toMatch(/^ATY-INF-\d{4}-\d{5}$/);
      expect(r.body.status).toBe('BORRADOR');
      reportId = r.body.id;
    });

    it('vista previa del borrador en PDF; sin PDF definitivo hasta emitir', async () => {
      const p = await users.jefe.b.getRaw(`/reports/${reportId}/preview`);
      expect(p.status).toBe(200);
      expect(p.headers['content-type']).toContain('application/pdf');
      expect((p.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
      expect((await users.jefe.b.getRaw(`/reports/${reportId}/pdf`)).status).toBe(422);
    });

    it('lo emite una persona distinta de quien lo preparó; el PDF queda con su huella', async () => {
      let r = await report();
      expect(
        (await users.jefe.b.send('post', `/reports/${reportId}/issue`, { version: r.version }))
          .status,
      ).toBe(403);
      expect(
        (await users.lab.b.send('post', `/reports/${reportId}/issue`, { version: r.version }))
          .status,
      ).toBe(403);
      const ok = await users.aprob.b.send('post', `/reports/${reportId}/issue`, {
        version: r.version,
      });
      expect(ok.status).toBe(201);
      expect(ok.body.status).toBe('EMITIDO');
      expect(ok.body.issuedBy.id).toBe(users.aprob.id);
      expect(ok.body.sha256).toMatch(/^[0-9a-f]{64}$/);
      const pdf = await users.aprob.b.getRaw(`/reports/${reportId}/pdf`);
      expect(pdf.status).toBe(200);
      expect(sha(pdf.body as Buffer)).toBe(ok.body.sha256);
      r = await report();
      // Emitido: no se edita ni se cambian sus ensayos (servicio y base de datos)
      expect(
        (
          await users.jefe.b.send('patch', `/reports/${reportId}`, {
            title: 'Otro título',
            version: r.version,
          })
        ).body.code,
      ).toBe('INFORME_NO_EDITABLE');
      await expect(
        prisma.$executeRawUnsafe(`UPDATE test_reports SET title = 'X' WHERE id = '${reportId}'`),
      ).rejects.toThrow(/inmutable/);
      await expect(
        prisma.$executeRawUnsafe(`DELETE FROM test_report_runs WHERE report_id = '${reportId}'`),
      ).rejects.toThrow(/emitido/);
      await expect(
        prisma.$executeRawUnsafe(`DELETE FROM test_reports WHERE id = '${reportId}'`),
      ).rejects.toThrow();
    });

    it('detecta un PDF alterado en el almacenamiento', async () => {
      const r = await report();
      const f = await prisma.storedFile.findUniqueOrThrow({ where: { id: r.file.id } });
      const target = path.join(app.get(StorageService).root, f.storageKey);
      const original = await readFile(target);
      await writeFile(target, Buffer.concat([original, Buffer.from('x')]));
      expect((await users.aprob.b.getRaw(`/reports/${reportId}/pdf`)).body.toString()).toContain(
        'INTEGRIDAD_ARCHIVO',
      );
      await writeFile(target, original);
      expect((await users.aprob.b.getRaw(`/reports/${reportId}/pdf`)).status).toBe(200);
    });

    it('una revisión reemplaza al informe al emitirse; el original se conserva', async () => {
      let r = await report();
      const rev = await users.jefe.b.send('post', `/reports/${reportId}/revise`, {
        reason: 'Corrección del título',
        version: r.version,
      });
      expect(rev.status).toBe(201);
      expect(rev.body.code).toBe(r.code);
      expect(rev.body.revision).toBe(1);
      expect(
        (
          await users.jefe.b.send('post', `/reports/${reportId}/revise`, {
            reason: 'Otra vez',
            version: r.version,
          })
        ).body.code,
      ).toBe('REVISION_EXISTENTE');
      let n1 = await report(rev.body.id);
      n1 = (
        await users.jefe.b.send('patch', `/reports/${n1.id}`, {
          title: 'Informe de ensayos F5 corregido',
          version: n1.version,
        })
      ).body;
      const issued = await users.aprob.b.send('post', `/reports/${n1.id}/issue`, {
        version: n1.version,
      });
      expect(issued.body.status).toBe('EMITIDO');
      expect(issued.body.supersedes.id).toBe(reportId);
      r = await report();
      expect(r.status).toBe('REEMPLAZADO');
      expect((await users.aprob.b.getRaw(`/reports/${reportId}/pdf`)).status).toBe(200);
    });

    it('anulación con motivo y en la bitácora', async () => {
      const all = (await users.jefe.b.get(`/reports?workOrderId=${woId}`)).body.data;
      const current = all.find((x: { status: string }) => x.status === 'EMITIDO');
      const r = await report(current.id);
      expect(
        (
          await users.jefe.b.send('post', `/reports/${r.id}/cancel`, {
            reason: 'Prueba',
            version: r.version,
          })
        ).status,
      ).toBe(403);
      const c = await admin.send('post', `/reports/${r.id}/cancel`, {
        reason: 'Emitido por error',
        version: r.version,
      });
      expect(c.body.status).toBe('ANULADO');
      const actions = (await prisma.auditLog.findMany({ where: { module: 'informes' } })).map(
        (a) => a.action,
      );
      expect(actions).toEqual(
        expect.arrayContaining(['crear', 'emitir', 'descargar', 'revisar', 'anular']),
      );
    });
  });

  describe('Gestión documental', () => {
    it('registra el documento y valida el tipo real del archivo', async () => {
      expect(
        (
          await users.lab.b.send('post', '/documents', {
            code: 'PG-01',
            title: 'Control de documentos',
            type: 'PROCEDIMIENTO',
          })
        ).status,
      ).toBe(403);
      const d = await users.cal.b.send('post', '/documents', {
        code: `PG-${n}`,
        title: 'Control de documentos',
        type: 'PROCEDIMIENTO',
        area: 'Calidad',
        ownerId: users.cal.id,
        reviewMonths: 24,
      });
      expect(d.status).toBe(201);
      docId = d.body.id;
      const fake = await users.cal.b.upload(
        `/documents/${docId}/versions`,
        { name: 'virus.pdf', content: Buffer.from('MZ ejecutable') },
        { changeSummary: 'Primera emisión' },
      );
      expect(fake.body.code).toBe('TIPO_ARCHIVO_NO_PERMITIDO');
      const v1 = await users.cal.b.upload(
        `/documents/${docId}/versions`,
        { name: 'PG-01 v1.pdf', content: PDF },
        { changeSummary: 'Primera emisión' },
      );
      expect(v1.status).toBe(201);
      expect(v1.body.number).toBe(1);
      expect(v1.body.status).toBe('BORRADOR');
      const again = await users.cal.b.upload(
        `/documents/${docId}/versions`,
        { name: 'PG-01 v1b.pdf', content: PDF },
        { changeSummary: 'Otra versión' },
      );
      expect(again.body.code).toBe('BORRADOR_PENDIENTE');
    });

    it('aprueba otra persona; la nueva versión deja obsoleta a la anterior', async () => {
      let d = (await users.cal.b.get(`/documents/${docId}`)).body;
      const v1 = d.versions[0];
      expect(
        (
          await users.cal.b.send('post', `/documents/versions/${v1.id}/approve`, {
            version: v1.version,
          })
        ).status,
      ).toBe(403);
      const ok = await users.cal2.b.send('post', `/documents/versions/${v1.id}/approve`, {
        version: v1.version,
      });
      expect(ok.body.status).toBe('VIGENTE');
      const v2 = await users.cal.b.upload(
        `/documents/${docId}/versions`,
        { name: 'PG-01 v2.pdf', content: Buffer.concat([PDF, Buffer.from('% v2\n')]) },
        { changeSummary: 'Actualiza responsables' },
      );
      // El laboratorista no ve borradores ajenos
      expect((await users.lab.b.getRaw(`/documents/versions/${v2.body.id}/file`)).status).toBe(403);
      await users.cal2.b.send('post', `/documents/versions/${v2.body.id}/approve`, {
        version: v2.body.version,
        effectiveAt: '2026-12-01',
      });
      d = (await users.cal.b.get(`/documents/${docId}`)).body;
      expect(
        d.versions.map((v: { number: number; status: string }) => `${v.number}:${v.status}`),
      ).toEqual(['2:VIGENTE', '1:OBSOLETA']);
      const list = (await users.lab.b.get('/documents?q=PG-')).body.data.find(
        (x: { id: string }) => x.id === docId,
      );
      expect(list.current.number).toBe(2);
      // Base de datos: una versión aprobada no cambia de archivo ni se elimina
      await expect(
        prisma.$executeRawUnsafe(
          `UPDATE document_versions SET change_summary = 'x' WHERE id = '${v2.body.id}'`,
        ),
      ).rejects.toThrow(/aprobación/);
      await expect(
        prisma.$executeRawUnsafe(`DELETE FROM document_versions WHERE id = '${v2.body.id}'`),
      ).rejects.toThrow();
      await expect(prisma.$executeRawUnsafe(`UPDATE stored_files SET size = 1`)).rejects.toThrow();
    });

    it('descarga con permiso y queda en la bitácora; rechazo y retiro con motivo', async () => {
      const d = (await users.lab.b.get(`/documents/${docId}`)).body;
      const f = await users.lab.b.getRaw(`/documents/versions/${d.versions[0].id}/file`);
      expect(f.status).toBe(200);
      expect(f.headers['content-disposition']).toContain(`PG-${n}-v2.pdf`);
      const v3 = await users.cal.b.upload(
        `/documents/${docId}/versions`,
        { name: 'v3.pdf', content: PDF },
        { changeSummary: 'Borrador incompleto' },
      );
      const rej = await users.cal2.b.send('post', `/documents/versions/${v3.body.id}/reject`, {
        reason: 'Falta anexo',
        version: v3.body.version,
      });
      expect(rej.body.status).toBe('RECHAZADA');
      const doc = (await users.cal.b.get(`/documents/${docId}`)).body;
      const ret = await users.cal.b.send('post', `/documents/${docId}/retire`, {
        reason: 'Reemplazado por manual',
        version: doc.version,
      });
      expect(ret.body.active).toBe(false);
      const after = (await users.cal.b.get(`/documents/${docId}`)).body;
      expect(after.versions.every((v: { status: string }) => v.status !== 'VIGENTE')).toBe(true);
      const actions = (await prisma.auditLog.findMany({ where: { module: 'documentos' } })).map(
        (a) => a.action,
      );
      expect(actions).toEqual(
        expect.arrayContaining([
          'crear',
          'nueva_version',
          'aprobar',
          'descargar',
          'rechazar',
          'retirar',
        ]),
      );
    });
  });
});
