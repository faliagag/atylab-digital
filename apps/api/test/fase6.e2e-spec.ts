import { INestApplication } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { computeRutDv } from '@atylab/validation';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { PasswordService } from '../src/modules/auth/password.service';
import { SignaturesService } from '../src/modules/signatures/signatures.service';
import { Browser, createTestApp } from './helpers';
import { makeCert, makeCrl, signPdf, type TestCert } from './pki';

const PWD = 'Nueva#Segura2026x';
const rut = (n: number) => `${n}-${computeRutDv(String(n))}`;
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const DEFINITION = {
  inputs: [{ key: 'masa', label: 'Masa', unit: 'g', min: '0' }],
  outputs: [{ key: 'doble', label: 'Doble', unit: 'g', formula: 'masa * 2', decimals: 1 }],
};

describe('Fase 6 — Firma electrónica y verificación pública (integración con PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let branchId: string;
  let admin: Browser;
  const users: Record<string, { b: Browser; id: string }> = {};
  let reportId: string;
  let verificationCode: string;
  let issued: Buffer;
  let afterFirst: Buffer;

  // PKI de prueba con una CRL servida localmente
  let crlServer: Server;
  let crlUp = true;
  let crl: Buffer;
  let ca: TestCert;
  let foreignCa: TestCert;
  let cert1: TestCert;
  let cert2: TestCert;
  let foreignCert: TestCert;
  const certIds: Record<string, string> = {};

  let n = 0;
  async function user(roleKey: string) {
    const email = `f6.${roleKey}.${++n}.${Date.now()}@atylab.test`;
    const org = await prisma.organization.findFirstOrThrow({ where: { kind: 'LABORATORIO' } });
    const role = await prisma.role.findUniqueOrThrow({ where: { key: roleKey } });
    const u = await prisma.user.create({
      data: {
        email,
        fullName: `F6 ${roleKey} ${n}`,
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
  const pem = (c: TestCert, name = 'cert.pem') => ({ name, content: Buffer.from(c.pem) });

  beforeAll(async () => {
    crlServer = createServer((req, res) => {
      if (!crlUp || req.url !== '/ca.crl') {
        res.statusCode = 503;
        return res.end();
      }
      res.setHeader('content-type', 'application/pkix-crl');
      res.end(crl);
    });
    await new Promise<void>((r) => crlServer.listen(0, '127.0.0.1', () => r()));
    const crlUrl = `http://127.0.0.1:${(crlServer.address() as AddressInfo).port}/ca.crl`;
    ca = makeCert({ cn: 'CA PRUEBA F6', ca: true });
    foreignCa = makeCert({ cn: 'CA AJENA F6', ca: true });
    cert1 = makeCert({ cn: 'Firmante Uno F6', issuer: ca, crlUrl });
    cert2 = makeCert({ cn: 'Firmante Dos F6', issuer: ca, crlUrl });
    foreignCert = makeCert({ cn: 'Firmante Ajeno F6', issuer: foreignCa, crlUrl });
    crl = await makeCrl(ca);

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
    users.f1 = await user('firmante');
    users.f2 = await user('firmante');

    // Un informe emitido con un ensayo aprobado
    const m = await users.jefe.b.send('post', '/test-methods', {
      code: `F6M-${n}`,
      name: 'Método F6',
      area: 'Pruebas',
    });
    const d = await users.jefe.b.send('post', `/test-methods/${m.body.id}/draft`, {
      definition: DEFINITION,
    });
    await admin.send('post', `/test-methods/${m.body.id}/versions/${d.body.id}/publish`);
    const t = await users.jefe.b.send('post', '/sample-types', {
      code: `F6T-${n}`,
      name: 'Tipo F6',
      material: 'Prueba',
    });
    const c = await admin.send('post', '/clients', {
      legalName: 'Cliente Fase 6 SpA',
      rut: rut(77_600_000 + (Date.now() % 100_000)),
    });
    const s = await admin.send('post', '/service-catalog', {
      code: `F6-${Date.now() % 100000}`,
      name: 'Servicio F6',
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
      description: 'Muestra F6',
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
        inputs: { masa: '10.5' },
        submit: true,
        version: r.version,
      })
    ).body;
    await users.rev.b.send('post', `/test-runs/${runId}/approve`, { version: r.version });
    const rep = await users.jefe.b.send('post', '/reports', {
      workOrderId: wo.body.id,
      title: 'Informe F6',
      testRunIds: [runId],
    });
    reportId = rep.body.id;
    verificationCode = rep.body.verificationCode;
    const iss = await users.aprob.b.send('post', `/reports/${reportId}/issue`, {
      version: rep.body.version,
    });
    expect(iss.body.status).toBe('EMITIDO');
  });
  afterAll(async () => {
    await prisma?.systemSetting.deleteMany({
      where: { key: { in: ['laboratorio', 'verificacion'] } },
    });
    await app?.close();
    crlServer?.close();
  });

  describe('Autoridades de confianza', () => {
    it('sólo el administrador de firma registra autoridades, y sólo certificados de CA', async () => {
      const anchorUpload = (b: Browser, c: TestCert, name: string) =>
        b.upload('/signatures/trust-anchors', pem(c), { name });
      expect((await anchorUpload(users.f1.b, ca, 'CA prueba')).status).toBe(403);
      expect((await anchorUpload(admin, cert1, 'No es CA')).body.code).toBe('NO_ES_AUTORIDAD');
      const ok = await anchorUpload(admin, ca, 'CA de prueba F6');
      expect(ok.status).toBe(201);
      expect((await anchorUpload(admin, ca, 'Otra vez')).body.code).toBe('AUTORIDAD_DUPLICADA');
      const list = await users.f1.b.get('/signatures/trust-anchors');
      expect(list.body.some((a: { name: string }) => a.name === 'CA de prueba F6')).toBe(true);
    });
  });

  describe('Certificados de los firmantes', () => {
    it('nunca acepta claves privadas; sólo certificados públicos', async () => {
      const r = await users.f1.b.upload(
        '/signatures/certificates',
        { name: 'clave.pem', content: Buffer.from(cert1.keyPem + cert1.pem) },
        {},
      );
      expect(r.body.code).toBe('CLAVE_PRIVADA');
      expect((await users.lab.b.upload('/signatures/certificates', pem(cert1), {})).status).toBe(
        403,
      );
    });

    it('el titular registra su certificado y lo aprueba otra persona', async () => {
      const r1 = await users.f1.b.upload('/signatures/certificates', pem(cert1), {});
      expect(r1.status).toBe(201);
      expect(r1.body.status).toBe('PENDIENTE');
      certIds.c1 = r1.body.id;
      const dup = await users.f2.b.upload('/signatures/certificates', pem(cert1), {});
      expect(dup.body.code).toBe('CERTIFICADO_DUPLICADO');
      // El titular no se aprueba a sí mismo (ni tiene el permiso)
      expect(
        (
          await users.f1.b.send('post', `/signatures/certificates/${certIds.c1}/approve`, {
            version: 1,
          })
        ).status,
      ).toBe(403);
      const ok = await admin.send('post', `/signatures/certificates/${certIds.c1}/approve`, {
        version: 1,
      });
      expect(ok.status).toBe(201);
      // Cada firmante sólo ve los suyos
      const mine = await users.f2.b.get('/signatures/certificates');
      expect(mine.body).toHaveLength(0);
    });

    it('no aprueba certificados de una autoridad no registrada', async () => {
      const r = await users.f2.b.upload('/signatures/certificates', pem(foreignCert), {});
      certIds.foreign = r.body.id;
      const ap = await admin.send('post', `/signatures/certificates/${certIds.foreign}/approve`, {
        version: 1,
      });
      expect(ap.body.code).toBe('CADENA_NO_CONFIABLE');
      const rej = await admin.send('post', `/signatures/certificates/${certIds.foreign}/reject`, {
        version: 1,
        reason: 'Autoridad no reconocida',
      });
      expect(rej.status).toBe(201);
    });
  });

  describe('Firma de un informe emitido', () => {
    it('se descarga el PDF oficial, el titular lo firma fuera de la plataforma y se valida', async () => {
      const doc = await users.f1.b.getRaw(`/signatures/reports/${reportId}/document`);
      expect(doc.status).toBe(200);
      issued = doc.body as Buffer;
      const rep = (await users.jefe.b.get(`/reports/${reportId}`)).body;
      expect(sha(issued)).toBe(rep.sha256);

      // PDF alterado → rechazado y no queda como firma
      const tampered = Buffer.from(await signPdf(issued, cert1, [ca]));
      const i = tampered.indexOf('/Producer');
      tampered[i + 3] = 'X'.charCodeAt(0);
      const bad = await users.f1.b.upload(
        `/signatures/reports/${reportId}`,
        {
          name: 'firmado.pdf',
          content: tampered,
        },
        {},
      );
      expect(bad.body.code).toBe('FIRMA_INVALIDA');

      const signed = await signPdf(issued, cert1, [ca]);
      const ok = await users.f1.b.upload(
        `/signatures/reports/${reportId}`,
        {
          name: 'firmado.pdf',
          content: signed,
        },
        {},
      );
      expect(ok.status, JSON.stringify(ok.body)).toBe(201);
      expect(ok.body.result).toBe('VALIDA');
      afterFirst = signed;
      const info = await users.jefe.b.get(`/signatures/reports/${reportId}`);
      expect(info.body.official.sha256).toBe(sha(signed));
      expect(info.body.signatures).toHaveLength(1);
      expect(info.body.signatures[0].signer.id).toBe(users.f1.id);
      // El PDF oficial descargable ahora es el firmado
      const again = await users.jefe.b.getRaw(`/signatures/reports/${reportId}/document`);
      expect(sha(again.body as Buffer)).toBe(sha(signed));
    });

    it('rechaza: firmar dos veces, certificado de otra persona y PDF que no es el oficial', async () => {
      const twice = await users.f1.b.upload(
        `/signatures/reports/${reportId}`,
        {
          name: 'f.pdf',
          content: await signPdf(afterFirst, cert1, [ca]),
        },
        {},
      );
      expect(twice.body.code).toBe('YA_FIRMADO');
      // f2 aún no tiene certificado aprobado: firma con el certificado de f1
      const other = await users.f2.b.upload(
        `/signatures/reports/${reportId}`,
        {
          name: 'f.pdf',
          content: await signPdf(afterFirst, cert1, [ca]),
        },
        {},
      );
      expect(other.body.code).toBe('FIRMA_INVALIDA');
      expect(
        other.body.details.checks.find((c: { key: string }) => c.key === 'FIRMANTE').status,
      ).toBe('FALLA');
      // Registra y aprueban su certificado; firma el PDF emitido original (no el oficial vigente)
      const r2 = await users.f2.b.upload('/signatures/certificates', pem(cert2), {});
      certIds.c2 = r2.body.id;
      await admin.send('post', `/signatures/certificates/${certIds.c2}/approve`, { version: 1 });
      const stale = await users.f2.b.upload(
        `/signatures/reports/${reportId}`,
        {
          name: 'f.pdf',
          content: await signPdf(issued, cert2, [ca]),
        },
        {},
      );
      expect(stale.body.code).toBe('FIRMA_INVALIDA');
      expect(
        stale.body.details.checks.find((c: { key: string }) => c.key === 'DOCUMENTO').status,
      ).toBe('FALLA');
    });

    it('sin CRL disponible la firma queda NO CONCLUYENTE; al revalidar pasa a VÁLIDA', async () => {
      crlUp = false;
      // La plataforma guarda las CRL descargadas unos minutos: se vacía para simular la caída
      (
        app.get(SignaturesService) as unknown as { crlCache: Map<string, unknown> }
      ).crlCache.clear();
      const signed = await signPdf(afterFirst, cert2, [ca]);
      const r = await users.f2.b.upload(
        `/signatures/reports/${reportId}`,
        {
          name: 'f.pdf',
          content: signed,
        },
        {},
      );
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect(r.body.result).toBe('NO_CONCLUYENTE');
      // No pasa a ser el documento oficial
      let info = await users.jefe.b.get(`/signatures/reports/${reportId}`);
      expect(info.body.official.sha256).toBe(sha(afterFirst));
      // Mientras esté pendiente no se agregan firmas
      expect(
        (
          await users.f2.b.upload(
            `/signatures/reports/${reportId}`,
            { name: 'f.pdf', content: signed },
            {},
          )
        ).body.code,
      ).toBe('FIRMA_PENDIENTE');
      // Otra persona sin permiso de administración no la revalida
      expect((await users.f1.b.send('post', `/signatures/${r.body.id}/revalidate`)).status).toBe(
        403,
      );
      crlUp = true;
      const re = await users.f2.b.send('post', `/signatures/${r.body.id}/revalidate`);
      expect(re.body.result).toBe('VALIDA');
      info = await users.jefe.b.get(`/signatures/reports/${reportId}`);
      expect(info.body.official.sha256).toBe(sha(signed));
      expect((await users.f2.b.send('post', `/signatures/${r.body.id}/revalidate`)).body.code).toBe(
        'FIRMA_VALIDADA',
      );
    });

    it('la base de datos impide modificar o eliminar firmas validadas y certificados', async () => {
      const s = await prisma.reportSignature.findFirstOrThrow({ where: { reportId, sequence: 1 } });
      await expect(
        prisma.reportSignature.update({ where: { id: s.id }, data: { result: 'INVALIDA' } }),
      ).rejects.toThrow();
      await expect(prisma.reportSignature.delete({ where: { id: s.id } })).rejects.toThrow();
      await expect(
        prisma.signerCertificate.update({
          where: { id: certIds.c1 },
          data: { certificatePem: 'x' },
        }),
      ).rejects.toThrow();
      await expect(
        prisma.signerCertificate.delete({ where: { id: certIds.c1 } }),
      ).rejects.toThrow();
    });
  });

  describe('Portal público de verificación', () => {
    const pub = (p: string) => request(app.getHttpServer()).get(`/api/v1/public/verification${p}`);

    it('verifica sin iniciar sesión y muestra estado, huellas y firmas (sin el cliente por defecto)', async () => {
      const r = await pub(`/${verificationCode.toLowerCase()}`);
      expect(r.status).toBe(200);
      expect(r.body.status).toBe('EMITIDO');
      expect(r.body.client).toBeNull();
      expect(r.body.signatures.map((s: { result: string }) => s.result)).toEqual([
        'VALIDA',
        'VALIDA',
      ]);
      expect(r.body.knownFiles).toHaveLength(3);
      expect(r.body.issuedSha256).toBe(sha(issued));
      expect(r.body.downloadAllowed).toBe(false);
      expect((await pub('/AAAA-BBBB-CCCC')).status).toBe(404);
      expect((await pub('/no-es-un-codigo')).status).toBe(404);
      expect((await pub(`/${verificationCode}/pdf`)).status).toBe(404);
    });

    it('la descarga y el cliente se habilitan en Configuración', async () => {
      const set = await admin.send('put', '/settings/verificacion', {
        value: { mostrarCliente: true, permitirDescarga: true },
        version: 1,
      });
      expect(set.status, JSON.stringify(set.body)).toBeLessThan(300);
      const r = await pub(`/${verificationCode}`);
      expect(r.body.client).toBe('Cliente Fase 6 SpA');
      const f = await pub(`/${verificationCode}/pdf`)
        .buffer(true)
        .parse((res, cb) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        });
      expect(f.status).toBe(200);
      expect(sha(f.body as Buffer)).toBe(r.body.officialSha256);
    });

    it('un borrador no se puede verificar', async () => {
      const d = await prisma.testReport.findFirst({ where: { status: 'BORRADOR' } });
      if (d) expect((await pub(`/${d.verificationCode}`)).status).toBe(404);
    });
  });
});
