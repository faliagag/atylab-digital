import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { PasswordService } from '../src/modules/auth/password.service';
import { Browser, createTestApp } from './helpers';

const PWD = 'Nueva#Segura2026x';
const today = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());
const inDays = (n: number) => {
  const d = new Date(`${today()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

describe('Fase 7 — Calidad ISO/IEC 17025 (integración con PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const u: Record<string, { b: Browser; id: string }> = {};

  let n = 0;
  async function user(roleKey: string) {
    const email = `f7.${roleKey}.${++n}.${Date.now()}@atylab.test`;
    const org = await prisma.organization.findFirstOrThrow({ where: { kind: 'LABORATORIO' } });
    const role = await prisma.role.findUniqueOrThrow({ where: { key: roleKey } });
    const branchId = (await prisma.branch.findFirstOrThrow({ orderBy: { createdAt: 'asc' } })).id;
    const usr = await prisma.user.create({
      data: {
        email,
        fullName: `F7 ${roleKey} ${n}`,
        organizationId: org.id,
        passwordHash: await app.get(PasswordService).hash(PWD),
        mustChangePassword: false,
        roles: { create: { roleId: role.id } },
        branches: { create: { branchId } },
      },
    });
    const b = new Browser(app);
    expect((await b.login(email, PWD)).status).toBe(200);
    return { b, id: usr.id };
  }

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    u.cal1 = await user('encargado_calidad');
    u.cal2 = await user('encargado_calidad');
    u.jefe = await user('jefe_laboratorio');
    u.lab = await user('laboratorista');
    u.lab2 = await user('laboratorista');
  });
  afterAll(async () => {
    await app?.close();
  });

  describe('No conformidades y acciones correctivas', () => {
    let ncId: string;
    const nc = async () => (await u.cal1.b.get(`/nonconformities/${ncId}`)).body;

    it('el laboratorista reporta un trabajo no conforme y sólo ve los suyos', async () => {
      const bad = await u.lab.b.send('post', '/nonconformities', {
        source: 'TRABAJO_NO_CONFORME',
        title: 'Probeta ensayada fuera de plazo',
        description: 'La probeta se ensayó un día después de la edad indicada.',
        detectedAt: inDays(1),
      });
      expect(bad.body.code).toBe('FECHA_FUTURA');
      const r = await u.lab.b.send('post', '/nonconformities', {
        source: 'TRABAJO_NO_CONFORME',
        title: 'Probeta ensayada fuera de plazo',
        description: 'La probeta se ensayó un día después de la edad indicada.',
        detectedAt: today(),
        containment: 'Se separaron los resultados afectados.',
      });
      expect(r.status).toBe(201);
      expect(r.body.code).toMatch(/^ATY-NC-\d{4}-\d{4}$/);
      ncId = r.body.id;
      expect((await u.lab2.b.get(`/nonconformities/${ncId}`)).status).toBe(404);
      const mine = await u.lab2.b.get('/nonconformities');
      expect(mine.body.data.some((x: { id: string }) => x.id === ncId)).toBe(false);
      // No puede tratarla ni cerrarla
      expect(
        (await u.lab.b.send('patch', `/nonconformities/${ncId}/treatment`, { version: 1 })).status,
      ).toBe(403);
    });

    it('tratamiento, acción no eficaz, nueva acción eficaz y cierre por otra persona', async () => {
      let r = await nc();
      r = (
        await u.jefe.b.send('patch', `/nonconformities/${ncId}/treatment`, {
          impact: 'Afecta un resultado no informado aún.',
          rootCause: 'Planificación de ensayos sin alerta de edad.',
          requiresCorrectiveAction: true,
          version: r.version,
        })
      ).body;
      expect(r.status).toBe('EN_TRATAMIENTO');

      const a1 = await u.cal1.b.send('post', `/nonconformities/${ncId}/actions`, {
        description: 'Agregar alerta de edad de probetas en la planificación.',
        responsibleId: u.jefe.id,
        dueDate: inDays(30),
      });
      expect(a1.status).toBe(201);
      expect(a1.body.code).toMatch(/^ATY-AC-/);
      // Cierre con acciones abiertas
      r = await nc();
      expect(
        (
          await u.cal2.b.send('post', `/nonconformities/${ncId}/close`, {
            closeNote: 'Cierre prematuro',
            version: r.version,
          })
        ).body.code,
      ).toBe('ACCIONES_ABIERTAS');
      // Sólo el responsable implementa
      expect(
        (
          await u.cal1.b.send('post', `/corrective-actions/${a1.body.id}/implement`, {
            implementationNote: 'Hecho',
            version: 1,
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await u.jefe.b.send('post', `/corrective-actions/${a1.body.id}/implement`, {
            implementationNote: 'Alerta configurada en la planilla de planificación.',
            version: 1,
          })
        ).status,
      ).toBe(201);
      const v = await u.cal1.b.send('post', `/corrective-actions/${a1.body.id}/verify`, {
        effective: false,
        verificationNote: 'Se repitió el problema la semana siguiente.',
        version: 2,
      });
      expect(v.status).toBe(201);
      r = await nc();
      expect(
        (
          await u.cal2.b.send('post', `/nonconformities/${ncId}/close`, {
            closeNote: 'Cierre',
            version: r.version,
          })
        ).body.code,
      ).toBe('SIN_ACCION_EFICAZ');

      // Segunda acción a cargo de cal1: no puede verificarla él mismo
      const a2 = await u.cal1.b.send('post', `/nonconformities/${ncId}/actions`, {
        description: 'Revisión diaria de edades por el encargado de calidad.',
        responsibleId: u.cal1.id,
        dueDate: inDays(10),
      });
      await u.cal1.b.send('post', `/corrective-actions/${a2.body.id}/implement`, {
        implementationNote: 'Revisión diaria registrada en el formulario.',
        version: 1,
      });
      expect(
        (
          await u.cal1.b.send('post', `/corrective-actions/${a2.body.id}/verify`, {
            effective: true,
            verificationNote: 'Funciona',
            version: 2,
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await u.cal2.b.send('post', `/corrective-actions/${a2.body.id}/verify`, {
            effective: true,
            verificationNote: 'Sin repeticiones en un mes de seguimiento.',
            version: 2,
          })
        ).status,
      ).toBe(201);

      r = await nc();
      const closed = await u.cal1.b.send('post', `/nonconformities/${ncId}/close`, {
        closeNote: 'Acción eficaz verificada; sin recurrencia.',
        version: r.version,
      });
      expect(closed.status, JSON.stringify(closed.body)).toBe(201);
      expect(closed.body.status).toBe('CERRADA');
      expect(closed.body.closedBy.id).toBe(u.cal1.id);
      // Las acciones del jefe se ven con alcance propio
      const mine = await u.jefe.b.get('/corrective-actions?mine=true');
      expect(mine.body.data.map((a: { id: string }) => a.id)).toEqual([a1.body.id]);
    });

    it('la base de datos impide modificar o eliminar una NC cerrada', async () => {
      await expect(
        prisma.nonconformity.update({ where: { id: ncId }, data: { title: 'X' } }),
      ).rejects.toThrow();
      await expect(prisma.nonconformity.delete({ where: { id: ncId } })).rejects.toThrow();
    });

    it('quien la registró no la cierra', async () => {
      const r = await u.cal1.b.send('post', '/nonconformities', {
        source: 'OTRO',
        title: 'Registro de temperatura incompleto',
        description: 'Falta el registro de temperatura del día anterior.',
        detectedAt: today(),
      });
      const t = await u.cal1.b.send('patch', `/nonconformities/${r.body.id}/treatment`, {
        impact: 'Sin impacto en resultados.',
        requiresCorrectiveAction: false,
        version: r.body.version,
      });
      expect(
        (
          await u.cal1.b.send('post', `/nonconformities/${r.body.id}/close`, {
            closeNote: 'Corregido',
            version: t.body.version,
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await u.cal2.b.send('post', `/nonconformities/${r.body.id}/close`, {
            closeNote: 'Corrección registrada; no requiere acción.',
            version: t.body.version,
          })
        ).body.status,
      ).toBe('CERRADA');
    });
  });

  describe('Quejas', () => {
    it('acuse, decisión, respuesta, NC asociada y cierre por otra persona', async () => {
      const c = await u.cal1.b.send('post', '/quality/complaints', {
        complainantName: 'Constructora de prueba',
        channel: 'Correo',
        receivedAt: today(),
        description: 'El informe llegó con el nombre de la obra equivocado.',
        handlerId: u.cal1.id,
      });
      expect(c.status).toBe(201);
      expect(c.body.code).toMatch(/^ATY-QJ-/);
      expect(
        (await u.cal2.b.send('post', `/quality/complaints/${c.body.id}/close`, { version: 1 })).body
          .code,
      ).toBe('QUEJA_INCOMPLETA');
      const t = await u.cal1.b.send('patch', `/quality/complaints/${c.body.id}`, {
        acknowledgedAt: today(),
        investigation: 'Error de digitación al crear la obra.',
        outcome: 'PROCEDENTE',
        response: 'Se emitirá una revisión del informe con el nombre correcto.',
        version: 1,
      });
      expect(t.body.status).toBe('EN_TRATAMIENTO');
      const ncr = await u.cal1.b.send('post', `/quality/complaints/${c.body.id}/nonconformity`, {
        version: t.body.version,
      });
      expect(ncr.status).toBe(201);
      expect(ncr.body.source).toBe('QUEJA');
      const cur = (await u.cal1.b.get(`/quality/complaints/${c.body.id}`)).body;
      expect(cur.nonconformity.id).toBe(ncr.body.id);
      expect(
        (
          await u.cal1.b.send('post', `/quality/complaints/${c.body.id}/close`, {
            version: cur.version,
          })
        ).status,
      ).toBe(403);
      const closed = await u.cal2.b.send('post', `/quality/complaints/${c.body.id}/close`, {
        version: cur.version,
      });
      expect(closed.body.status).toBe('CERRADA');
      expect((await u.lab.b.get('/quality/complaints')).status).toBe(403);
    });
  });

  describe('Riesgos y oportunidades', () => {
    it('escala 1 a 5, ordenados por nivel, y edición con versión', async () => {
      const bad = await u.cal1.b.send('post', '/quality/risks', {
        kind: 'RIESGO',
        category: 'IMPARCIALIDAD',
        title: 'Presión comercial',
        description: 'Presión comercial sobre los resultados.',
        likelihood: 6,
        impact: 3,
      });
      expect(bad.status).toBe(400);
      const r1 = await u.cal1.b.send('post', '/quality/risks', {
        kind: 'RIESGO',
        category: 'IMPARCIALIDAD',
        title: 'Presión comercial sobre resultados',
        description: 'Un cliente relevante presiona por resultados conformes.',
        likelihood: 2,
        impact: 5,
        ownerId: u.cal1.id,
        reviewDate: inDays(90),
      });
      expect(r1.body.code).toMatch(/^ATY-RG-/);
      await u.cal1.b.send('post', '/quality/risks', {
        kind: 'OPORTUNIDAD',
        category: 'OPERACIONAL',
        title: 'Digitalizar la planificación',
        description: 'Reducir errores de planificación con alertas.',
        likelihood: 1,
        impact: 2,
      });
      const list = await u.cal1.b.get('/quality/risks');
      expect(list.body[0].score).toBeGreaterThanOrEqual(list.body[1].score);
      const up = await u.cal1.b.send('patch', `/quality/risks/${r1.body.id}`, {
        treatment: 'Declaración de imparcialidad y revisión independiente.',
        residualLikelihood: 1,
        residualImpact: 5,
        status: 'EN_TRATAMIENTO',
        version: 1,
      });
      expect(up.body.status).toBe('EN_TRATAMIENTO');
      expect(
        (
          await u.cal1.b.send('patch', `/quality/risks/${r1.body.id}`, {
            likelihood: 3,
            version: 1,
          })
        ).status,
      ).toBe(409);
    });
  });

  describe('Auditorías internas', () => {
    it('independencia, hallazgos sólo en ejecución, NC automática y cierre', async () => {
      const bad = await u.cal1.b.send('post', '/quality/audits', {
        title: 'Auditoría interna de equipos',
        scope: 'Equipos y calibraciones',
        criteria: 'NCh-ISO/IEC 17025:2017 cláusula 6.4',
        plannedDate: inDays(5),
        leadAuditorId: u.jefe.id,
        auditeeId: u.jefe.id,
      });
      expect(bad.body.code).toBe('AUDITOR_NO_INDEPENDIENTE');
      const a = await u.cal1.b.send('post', '/quality/audits', {
        title: 'Auditoría interna de laboratorio',
        scope: 'Ejecución de ensayos y registros técnicos',
        criteria: 'NCh-ISO/IEC 17025:2017 cláusulas 7.5 y 7.7',
        area: 'Laboratorio',
        plannedDate: inDays(5),
        leadAuditorId: u.cal2.id,
        auditeeId: u.jefe.id,
      });
      expect(a.body.code).toMatch(/^ATY-AUD-/);
      const finding = {
        type: 'NO_CONFORMIDAD',
        clause: '7.5',
        description: 'Registros técnicos sin la identificación de quien revisó.',
        evidence: 'Tres registros de la semana 50.',
      };
      expect(
        (await u.cal2.b.send('post', `/quality/audits/${a.body.id}/findings`, finding)).body.code,
      ).toBe('AUDITORIA_NO_EN_EJECUCION');
      const s = await u.cal2.b.send('post', `/quality/audits/${a.body.id}/start`, { version: 1 });
      expect(s.body.status).toBe('EN_EJECUCION');
      let d = (await u.cal2.b.send('post', `/quality/audits/${a.body.id}/findings`, finding)).body;
      d = (
        await u.cal2.b.send('post', `/quality/audits/${a.body.id}/findings`, {
          type: 'OBSERVACION',
          description: 'El formulario de recepción podría simplificarse.',
        })
      ).body;
      expect(d.findings).toHaveLength(2);
      expect(d.findings[0].nonconformity.code).toMatch(/^ATY-NC-/);
      expect(d.findings[1].nonconformity).toBeNull();
      const ncr = await prisma.nonconformity.findUniqueOrThrow({
        where: { id: d.findings[0].nonconformity.id },
      });
      expect(ncr.source).toBe('AUDITORIA_INTERNA');
      expect(
        (
          await u.cal2.b.send('post', `/quality/audits/${a.body.id}/cancel`, {
            reason: 'Ya no se requiere',
            version: d.version,
          })
        ).body.code,
      ).toBe('AUDITORIA_CON_HALLAZGOS');
      const c = await u.cal2.b.send('post', `/quality/audits/${a.body.id}/close`, {
        conclusions: 'El sistema es eficaz con una no conformidad menor en registros.',
        version: d.version,
      });
      expect(c.body.status).toBe('CERRADA');
      await expect(
        prisma.auditFinding.update({
          where: { id: d.findings[1].id },
          data: { description: 'Cambiado' },
        }),
      ).rejects.toThrow();
    });
  });

  describe('Revisión por la dirección e indicadores', () => {
    it('la aprueba otra persona y queda congelada con los indicadores', async () => {
      const r = await u.cal1.b.send('post', '/quality/reviews', {
        reviewDate: today(),
        participants: 'Dirección, encargado de calidad, jefe de laboratorio',
        inputs: 'Resultados de auditorías, quejas, no conformidades y riesgos del período.',
        outputs: 'Se aprueba reforzar la planificación y capacitar en registros técnicos.',
      });
      expect(r.body.code).toMatch(/^ATY-RD-/);
      expect(
        (await u.cal1.b.send('post', `/quality/reviews/${r.body.id}/approve`, { version: 1 }))
          .status,
      ).toBe(403);
      const ap = await u.cal2.b.send('post', `/quality/reviews/${r.body.id}/approve`, {
        version: 1,
      });
      expect(ap.body.status).toBe('APROBADA');
      expect(ap.body.indicators.nonconformities.closed).toBeGreaterThanOrEqual(2);
      expect(
        (
          await u.cal1.b.send('patch', `/quality/reviews/${r.body.id}`, {
            outputs: 'Otra cosa distinta',
            version: 2,
          })
        ).body.code,
      ).toBe('REVISION_APROBADA');
      const sum = await u.cal1.b.get('/quality/summary');
      expect(sum.body.complaints.open).toBeGreaterThanOrEqual(0);
      expect(sum.body.lastReview.code).toBe(r.body.code);
      expect(sum.body.risks.top.length).toBeGreaterThan(0);
    });
  });
});
