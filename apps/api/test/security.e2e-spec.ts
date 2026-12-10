import { INestApplication } from '@nestjs/common';
import { Client } from 'pg';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { base32Decode, hotp } from '../src/common/security/totp';
import { Browser, createTestApp } from './helpers';

const SUPER = { email: 'super@atylab.test', password: 'Prueba#Segura2026' };
const NEW_PWD = 'Nueva#Segura2026x';
const totpNow = (secret: string) => hotp(base32Decode(secret), Math.floor(Date.now() / 30_000));

describe('Fase 1 — Seguridad, RBAC y bitácora (integración con PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: Browser;
  let roleIds: Record<string, string>;
  let branchId: string;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    roleIds = Object.fromEntries((await prisma.role.findMany()).map((r) => [r.key, r.id]));
    branchId = (await prisma.branch.findFirstOrThrow()).id;
    admin = new Browser(app);
  });
  afterAll(async () => app?.close());

  let seq = 0;
  async function createUser(roleKey: string) {
    const email = `${roleKey}.${++seq}.${Date.now()}@atylab.test`;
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
    return { browser: b, id: res.body.user.id as string, email };
  }

  describe('Autenticación', () => {
    it('rechaza credenciales inválidas sin revelar si el usuario existe', async () => {
      const b = new Browser(app);
      const r1 = await b.login('noexiste@atylab.test', 'x');
      const r2 = await b.login(SUPER.email, 'incorrecta');
      expect([r1.status, r2.status]).toEqual([401, 401]);
      expect(r1.body.message).toBe(r2.body.message);
    });

    it('obliga a cambiar la contraseña inicial y aplica la política', async () => {
      const login = await admin.login(SUPER.email, SUPER.password);
      expect(login.status).toBe(200);
      expect(login.body.user.mustChangePassword).toBe(true);
      expect((await admin.get('/users')).body.code).toBe('CAMBIO_CLAVE_REQUERIDO');
      const weak = await admin.send('post', '/auth/change-password', {
        currentPassword: SUPER.password,
        newPassword: 'debil',
      });
      expect(weak.status).toBe(422);
      expect(weak.body.code).toBe('CLAVE_NO_CUMPLE_POLITICA');
      expect(
        (
          await admin.send('post', '/auth/change-password', {
            currentPassword: SUPER.password,
            newPassword: NEW_PWD,
          })
        ).status,
      ).toBe(200);
      expect((await admin.get('/users')).status).toBe(200);
    });

    it('almacena contraseñas con Argon2id', async () => {
      const u = await prisma.user.findUniqueOrThrow({ where: { email: SUPER.email } });
      expect(u.passwordHash.startsWith('$argon2id$')).toBe(true);
    });

    it('exige token CSRF en operaciones con cookies', async () => {
      const r = await admin.send(
        'post',
        '/users',
        { email: 'x@atylab.test', fullName: 'Xxx', roleIds: [] },
        { csrf: false },
      );
      expect(r.status).toBe(403);
      expect(r.body.message).toMatch(/CSRF/);
    });

    it('bloquea temporalmente tras intentos fallidos y lo registra', async () => {
      const { email } = await createUser('laboratorista');
      const b = new Browser(app);
      for (let i = 0; i < 3; i++)
        expect((await b.login(email, 'Incorrecta#2026x')).status).toBe(401);
      const locked = await b.login(email, NEW_PWD);
      expect(locked.status).toBe(401);
      expect(locked.body.code).toBe('BLOQUEO_TEMPORAL');
      const events = await prisma.loginEvent.findMany({ where: { email } });
      expect(events.filter((e) => e.result === 'CREDENCIALES_INVALIDAS')).toHaveLength(3);
      expect(events.some((e) => e.result === 'BLOQUEO_TEMPORAL')).toBe(true);
    });

    it('rota el refresh token y revoca la sesión ante reutilización', async () => {
      const { email } = await createUser('comercial');
      const b = new Browser(app);
      await b.login(email, NEW_PWD);
      const oldRefresh = b.cookie('atylab_rt');
      expect((await b.send('post', '/auth/refresh')).status).toBe(200);
      expect(b.cookie('atylab_rt')).not.toBe(oldRefresh);
      const attacker = new Browser(app);
      attacker.cookies = { atylab_rt: oldRefresh!, atylab_csrf: 'tokencsrf' };
      expect((await attacker.send('post', '/auth/refresh')).status).toBe(401);
      expect((await b.get('/auth/me')).status).toBe(401);
    });

    it('MFA TOTP: activación, login en dos pasos y código de recuperación de un solo uso', async () => {
      const { browser, email } = await createUser('gerencia');
      const setup = await browser.send('post', '/auth/mfa/setup');
      expect(setup.status).toBe(200);
      expect(setup.body.qrDataUrl).toMatch(/^data:image\/png;base64,/);
      expect((await browser.send('post', '/auth/mfa/enable', { code: '000000' })).status).toBe(422);
      const enable = await browser.send('post', '/auth/mfa/enable', {
        code: totpNow(setup.body.secret),
      });
      expect(enable.body.recoveryCodes).toHaveLength(10);
      const stored = await prisma.user.findUniqueOrThrow({ where: { email } });
      expect(stored.mfaSecretEnc).not.toContain(setup.body.secret);

      const b = new Browser(app);
      const step1 = await b.login(email, NEW_PWD);
      expect(step1.body).toEqual({ mfaRequired: true, mfaToken: expect.any(String) });
      expect(b.cookie('atylab_at')).toBeUndefined();
      expect(
        (
          await b.send('post', '/auth/mfa/verify', {
            mfaToken: step1.body.mfaToken,
            code: totpNow(setup.body.secret),
          })
        ).status,
      ).toBe(200);
      expect((await b.get('/auth/me')).status).toBe(200);

      const rc = enable.body.recoveryCodes[0];
      const b2 = new Browser(app);
      const s2 = await b2.login(email, NEW_PWD);
      expect(
        (await b2.send('post', '/auth/mfa/verify', { mfaToken: s2.body.mfaToken, code: rc }))
          .status,
      ).toBe(200);
      const b3 = new Browser(app);
      const s3 = await b3.login(email, NEW_PWD);
      expect(
        (await b3.send('post', '/auth/mfa/verify', { mfaToken: s3.body.mfaToken, code: rc }))
          .status,
      ).toBe(401);
    });
  });

  describe('Autorización RBAC', () => {
    it('niega endpoints sin permiso y registra el intento en la bitácora', async () => {
      const { browser, id } = await createUser('laboratorista');
      expect((await browser.get('/users')).status).toBe(403);
      expect(
        await prisma.auditLog.findFirst({ where: { userId: id, result: 'DENEGADO' } }),
      ).not.toBeNull();
    });

    it('entrega permisos efectivos para construir el menú', async () => {
      const { browser } = await createUser('laboratorista');
      const codes = (await browser.get('/auth/me')).body.permissions.map(
        (p: { code: string }) => p.code,
      );
      expect(codes).toContain('muestras:ver');
      expect(codes).not.toContain('usuarios:ver');
    });

    it('impide la escalada de privilegios al asignar roles', async () => {
      const { browser } = await createUser('administrador_general');
      const target = await createUser('comercial');
      expect(
        (
          await browser.send('put', `/users/${target.id}/roles`, {
            roleIds: [roleIds.superadministrador],
          })
        ).status,
      ).toBe(403);
      expect(
        (await browser.send('put', `/users/${target.id}/roles`, { roleIds: [roleIds.firmante] }))
          .status,
      ).toBe(403);
    });

    it('nadie puede modificar sus propios roles', async () => {
      const me = await admin.get('/auth/me');
      const r = await admin.send('put', `/users/${me.body.id}/roles`, {
        roleIds: [roleIds.superadministrador, roleIds.gerencia],
      });
      expect(r.status).toBe(403);
      expect(r.body.code).toBe('ACCION_SOBRE_SI_MISMO');
    });

    it('Superadministrador inmutable, firma no delegable y concurrencia en roles', async () => {
      const superRole = await admin.get(`/roles/${roleIds.superadministrador}`);
      expect(
        (
          await admin.send('put', `/roles/${roleIds.superadministrador}/permissions`, {
            grants: [],
            version: superRole.body.version,
          })
        ).body.code,
      ).toBe('ROL_PROTEGIDO');
      const created = await admin.send('post', '/roles', {
        key: `rol_prueba_${Date.now()}`,
        name: `Rol prueba ${Date.now()}`,
      });
      expect(created.status).toBe(201);
      const bad = await admin.send('put', `/roles/${created.body.id}/permissions`, {
        grants: [{ code: 'firma:firmar', scope: 'global' }],
        version: created.body.version,
      });
      expect(bad.body.code).toBe('FIRMA_PERSONAL');
      const ok = await admin.send('put', `/roles/${created.body.id}/permissions`, {
        grants: [{ code: 'muestras:ver', scope: 'sucursal' }],
        version: created.body.version,
      });
      expect(ok.status).toBe(200);
      const stale = await admin.send('put', `/roles/${created.body.id}/permissions`, {
        grants: [],
        version: created.body.version,
      });
      expect(stale.status).toBe(409);
    });

    it('un usuario CLIENTE no accede a ningún endpoint interno', async () => {
      const org = await prisma.organization.create({
        data: { kind: 'CLIENTE', legalName: `Cliente prueba ${Date.now()}` },
      });
      const res = await admin.send('post', '/users', {
        email: `cli${Date.now()}@cliente.test`,
        fullName: 'Cliente',
        type: 'CLIENTE',
        organizationId: org.id,
        roleIds: [roleIds.cliente],
      });
      expect(res.status).toBe(201);
      const b = new Browser(app);
      await b.login(res.body.user.email, res.body.temporaryPassword);
      await b.send('post', '/auth/change-password', {
        currentPassword: res.body.temporaryPassword,
        newPassword: NEW_PWD,
      });
      expect((await b.get('/auth/me')).status).toBe(200);
      for (const path of ['/users', '/roles', '/audit-logs', '/dashboard/summary', '/branches'])
        expect((await b.get(path)).status).toBe(403);
    });

    it('no permite asignar un rol interno a un usuario cliente', async () => {
      const org = await prisma.organization.create({
        data: { kind: 'CLIENTE', legalName: `Cliente prueba 2 ${Date.now()}` },
      });
      const res = await admin.send('post', '/users', {
        email: `cli2${Date.now()}@cliente.test`,
        fullName: 'Cliente 2',
        type: 'CLIENTE',
        organizationId: org.id,
        roleIds: [roleIds.gerencia],
      });
      expect(res.body.code).toBe('ROL_INCOMPATIBLE');
    });
  });

  describe('Gestión de usuarios', () => {
    it('valida RUT chileno y rechaza campos no permitidos', async () => {
      const r = await admin.send('post', '/users', {
        email: 'rut@atylab.test',
        fullName: 'Rut Malo',
        rut: '12.345.678-9',
        roleIds: [roleIds.comercial],
      });
      expect(r.status).toBe(400);
      expect(JSON.stringify(r.body.details)).toMatch(/RUT inválido/);
      expect(
        (
          await admin.send('post', '/users', {
            email: 'e@atylab.test',
            fullName: 'Extra',
            roleIds: [],
            isAdmin: true,
          })
        ).status,
      ).toBe(400);
    });

    it('bloquear un usuario cierra sus sesiones de inmediato', async () => {
      const { browser, id, email } = await createUser('comercial');
      expect((await browser.get('/auth/me')).status).toBe(200);
      expect(
        (await admin.send('post', `/users/${id}/block`, { reason: 'Prueba de bloqueo' })).status,
      ).toBe(200);
      expect((await browser.get('/auth/me')).status).toBe(401);
      expect((await new Browser(app).login(email, NEW_PWD)).body.code).toBe('USUARIO_BLOQUEADO');
    });

    it('control de concurrencia optimista al editar', async () => {
      const { id } = await createUser('comercial');
      const u = await admin.get(`/users/${id}`);
      expect(
        (
          await admin.send('patch', `/users/${id}`, {
            fullName: 'Nombre A',
            version: u.body.version,
          })
        ).status,
      ).toBe(200);
      expect(
        (
          await admin.send('patch', `/users/${id}`, {
            fullName: 'Nombre B',
            version: u.body.version,
          })
        ).status,
      ).toBe(409);
    });

    it('restablecer contraseña entrega una temporal y obliga a cambiarla', async () => {
      const { id, email } = await createUser('comercial');
      const r = await admin.send('post', `/users/${id}/reset-password`, {
        reason: 'Olvido de contraseña',
      });
      expect(r.body.temporaryPassword).toHaveLength(16);
      expect(
        (await new Browser(app).login(email, r.body.temporaryPassword)).body.user
          .mustChangePassword,
      ).toBe(true);
    });
  });

  describe('Bitácora de auditoría', () => {
    it('registra valor anterior, valor nuevo, motivo y correlación, sin secretos', async () => {
      const { id } = await createUser('comercial');
      await admin.send('post', `/users/${id}/deactivate`, { reason: 'Término de contrato' });
      const log = await prisma.auditLog.findFirstOrThrow({
        where: { entityId: id, action: 'desactivar' },
      });
      expect(log.before).toEqual({ status: 'ACTIVO' });
      expect(log.after).toEqual({ status: 'INACTIVO' });
      expect(log.reason).toBe('Término de contrato');
      expect(log.correlationId).toBeTruthy();
      const creation = await prisma.auditLog.findFirstOrThrow({
        where: { entityId: id, action: 'crear' },
      });
      expect(JSON.stringify(creation.after)).not.toMatch(/argon2/);
    });

    it('la base de datos impide modificar o borrar registros de auditoría y de acceso', async () => {
      const c = new Client({ connectionString: process.env.DATABASE_URL });
      await c.connect();
      try {
        await expect(c.query('UPDATE audit_logs SET reason = $1', ['alterado'])).rejects.toThrow();
        await expect(c.query('DELETE FROM audit_logs')).rejects.toThrow();
        await expect(c.query('DELETE FROM login_events')).rejects.toThrow();
        await expect(c.query('TRUNCATE audit_logs')).rejects.toThrow();
      } finally {
        await c.end();
      }
    });

    it('la verificación de la cadena detecta una alteración hecha fuera de la aplicación', async () => {
      expect((await admin.get('/audit-logs/verify')).body.valid).toBe(true);
      // Escenario de manipulación en la base de pruebas: alguien con privilegios de dueño
      // deshabilita el trigger y edita un registro. La cadena de hash debe delatarlo.
      const owner = new Client({ connectionString: process.env.TEST_DATABASE_MIGRATION_URL });
      await owner.connect();
      const tamper = async (sql: string, params: unknown[] = []) => {
        await owner.query('ALTER TABLE audit_logs DISABLE TRIGGER audit_logs_immutable');
        try {
          return await owner.query(sql, params);
        } finally {
          await owner.query('ALTER TABLE audit_logs ENABLE TRIGGER audit_logs_immutable');
        }
      };
      try {
        const target = await owner.query<{ sequence: string; reason: string | null }>(
          'SELECT sequence, reason FROM audit_logs WHERE sequence = (SELECT max(sequence) - 2 FROM audit_logs)',
        );
        await tamper("UPDATE audit_logs SET reason = 'manipulado' WHERE sequence = $1", [
          target.rows[0].sequence,
        ]);
        const v = await admin.get('/audit-logs/verify');
        expect(v.body.valid).toBe(false);
        expect(v.body.reason).toBe('Contenido alterado');
        // Se restituye el valor original: la cadena vuelve a ser íntegra (la base de pruebas queda limpia).
        await tamper('UPDATE audit_logs SET reason = $1 WHERE sequence = $2', [
          target.rows[0].reason,
          target.rows[0].sequence,
        ]);
        expect((await admin.get('/audit-logs/verify')).body.valid).toBe(true);
      } finally {
        await owner.end();
      }
    });
  });
});
