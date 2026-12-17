import { INestApplication } from '@nestjs/common';
import { computeRutDv } from '@atylab/validation';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { PasswordService } from '../src/modules/auth/password.service';
import { Browser, createTestApp } from './helpers';

const PWD = 'Nueva#Segura2026x';
const rut = (n: number) => `${n}-${computeRutDv(String(n))}`;

describe('Fase 9 — Reportes e indicadores (integración con PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const u: Record<string, Browser> = {};

  let n = 0;
  async function user(roleKey: string) {
    const email = `f9.${roleKey}.${++n}.${Date.now()}@atylab.test`;
    const org = await prisma.organization.findFirstOrThrow({ where: { kind: 'LABORATORIO' } });
    const role = await prisma.role.findUniqueOrThrow({ where: { key: roleKey } });
    const branchId = (await prisma.branch.findFirstOrThrow({ orderBy: { createdAt: 'asc' } })).id;
    await prisma.user.create({
      data: {
        email,
        fullName: `F9 ${roleKey} ${n}`,
        organizationId: org.id,
        passwordHash: await app.get(PasswordService).hash(PWD),
        mustChangePassword: false,
        roles: { create: { roleId: role.id } },
        branches: { create: { branchId } },
      },
    });
    const b = new Browser(app);
    expect((await b.login(email, PWD)).status).toBe(200);
    return b;
  }

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    u.ger = await user('gerencia');
    u.lab = await user('laboratorista');
    u.cal = await user('encargado_calidad');
    u.jefe = await user('jefe_laboratorio');
  });
  afterAll(async () => {
    await app?.close();
  });

  it('sólo roles con acceso a reportes; exportar requiere su propio permiso', async () => {
    expect((await u.lab!.get('/analytics/operations')).status).toBe(403);
    expect((await u.jefe!.get('/analytics/operations')).status).toBe(200);
    expect((await u.jefe!.getRaw('/analytics/operacion/export')).status).toBe(403);
    expect((await u.ger!.get('/analytics/finance')).status).toBe(200);
  });

  it('valida el período y por defecto muestra 12 meses', async () => {
    const def = await u.ger!.get('/analytics/operations');
    expect(def.body.period.months).toHaveLength(12);
    expect(def.body.monthly).toHaveLength(12);
    const sum = def.body.monthly.reduce((a: number, m: { samples: number }) => a + m.samples, 0);
    expect(def.body.totals.samples).toBe(sum);
    expect(
      (await u.ger!.get('/analytics/operations?from=2026-05-01&to=2026-01-01')).body.code,
    ).toBe('PERIODO_INVALIDO');
    expect(
      (await u.ger!.get('/analytics/operations?from=2020-01-01&to=2026-01-01')).body.code,
    ).toBe('PERIODO_EXTENSO');
    expect((await u.ger!.get('/analytics/operations?from=01-01-2026')).status).toBe(400);
  });

  it('calidad: cuenta las no conformidades por mes de detección y por origen', async () => {
    const q = '/analytics/quality?from=2026-03-01&to=2026-03-31';
    const before = (await u.cal!.get(q)).body;
    const nc = await u.cal!.send('post', '/nonconformities', {
      source: 'CONTROL_CALIDAD',
      title: 'NC para indicadores F9',
      description: 'Registro de prueba para comprobar los indicadores mensuales.',
      detectedAt: '2026-03-10',
    });
    expect(nc.status).toBe(201);
    const after = (await u.cal!.get(q)).body;
    expect(after.monthly[0].ncOpened).toBe(before.monthly[0].ncOpened + 1);
    const src = (r: { ncBySource: { source: string; count: number }[] }) =>
      r.ncBySource.find((s) => s.source === 'CONTROL_CALIDAD')?.count ?? 0;
    expect(src(after)).toBe(src(before) + 1);
  });

  it('finanzas: lo recaudado se agrupa por fecha de pago', async () => {
    const c = await prisma.client.findFirst({ where: { status: 'ACTIVO' } });
    const client =
      c ??
      (await (async () => {
        const org = await prisma.organization.create({
          data: { kind: 'CLIENTE', legalName: 'Cliente F9' },
        });
        return prisma.client.create({
          data: { organizationId: org.id, rut: rut(77_900_000 + n), legalName: 'Cliente F9' },
        });
      })());
    const q = '/analytics/finance?from=2025-02-01&to=2025-02-28';
    const before = (await u.ger!.get(q)).body;
    await prisma.payment.create({
      data: {
        clientId: client.id,
        paidAt: new Date('2025-02-15T00:00:00Z'),
        amount: 119000,
        method: 'TRANSFERENCIA',
      },
    });
    const after = (await u.ger!.get(q)).body;
    expect(after.monthly[0].collected).toBe(before.monthly[0].collected + 119000);
    expect(after.totals.collected).toBe(before.totals.collected + 119000);
    expect(after.receivables.buckets).toHaveProperty('total');
  });

  it('comercial y operación entregan tasas y plazos sin metas inventadas', async () => {
    const com = (await u.ger!.get('/analytics/commercial')).body;
    expect(com.quotations).toHaveProperty('winRate');
    expect(com.quotations.winRate === null || typeof com.quotations.winRate === 'number').toBe(
      true,
    );
    const op = (await u.ger!.get('/analytics/operations')).body;
    expect(Object.keys(op.backlog)).toEqual(['PENDIENTE', 'EN_PROCESO', 'REGISTRADO', 'RECHAZADO']);
    expect(op.turnaround).toHaveProperty('medianDays');
    expect(JSON.stringify(op)).not.toMatch(/meta|objetivo|target/i);
  });

  it('exporta CSV para planillas y deja la exportación en la bitácora', async () => {
    const r = await u.ger!.getRaw('/analytics/calidad/export?from=2026-03-01&to=2026-04-30');
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toMatch(/text\/csv/);
    const text = (r.body as Buffer).toString('utf8');
    expect(text.charCodeAt(0)).toBe(0xfeff);
    const lines = text.slice(1).trim().split('\r\n');
    expect(lines[0]).toBe(
      'Mes;No conformidades detectadas;No conformidades cerradas;Quejas recibidas',
    );
    expect(lines[1]).toMatch(/^03-2026;\d+;\d+;\d+$/);
    expect(lines).toHaveLength(3);
    expect((await u.ger!.getRaw('/analytics/otro/export')).status).toBe(422);
    expect(
      await prisma.auditLog.count({
        where: { module: 'reportes', action: 'exportar', entityId: 'calidad' },
      }),
    ).toBeGreaterThan(0);
  });
});
