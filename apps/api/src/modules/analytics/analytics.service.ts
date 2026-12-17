import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { BusinessError } from '../../common/http/errors';
import { chileToday } from '../equipment/fitness';
import { FinanceService } from '../finance/finance.service';
import type { PeriodDto } from './analytics.dto';

type Row = { m: string; v: number | string | bigint | Prisma.Decimal | null };
export interface Period {
  from: string;
  to: string;
  months: string[];
}

const TZ = 'America/Santiago';
const num = (v: Row['v']) => (v === null || v === undefined ? 0 : Number(v));
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Percentil sobre valores ya ordenados (interpolación lineal). */
export function percentile(sorted: number[], p: number): number | null {
  if (!sorted.length) return null;
  const i = (sorted.length - 1) * p;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return Math.round((sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (i - lo)) * 10) / 10;
}

/** Meses AAAA-MM entre dos fechas AAAA-MM-DD (ambos incluidos). */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  const ey = Number(to.slice(0, 4));
  const em = Number(to.slice(5, 7));
  while (y < ey || (y === ey && m <= em)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

/**
 * Indicadores de gestión (Fase 9), calculados en línea sobre los registros reales. Los meses se
 * agrupan en hora de Chile. No hay metas ni umbrales predefinidos: los define la dirección.
 */
@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly finance: FinanceService,
  ) {}

  period(dto: PeriodDto): Period {
    const today = iso(chileToday());
    const to = dto.to ?? today;
    let from = dto.from;
    if (!from) {
      const d = new Date(`${to.slice(0, 7)}-01T00:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() - 11);
      from = iso(d);
    }
    if (from > to)
      throw new BusinessError('PERIODO_INVALIDO', 'La fecha inicial es posterior a la final');
    const months = monthsBetween(from, to);
    if (months.length > 36)
      throw new BusinessError('PERIODO_EXTENSO', 'El período no puede superar 36 meses');
    return { from, to, months };
  }

  /** Límites del período como instantes (inicio del día en Chile; fin exclusivo). */
  private bounds(p: Period) {
    const end = new Date(`${p.to}T00:00:00Z`);
    end.setUTCDate(end.getUTCDate() + 1);
    return { from: p.from, toExcl: iso(end) };
  }

  /** Serie mensual a partir de una consulta que devuelve (m, v); completa con ceros. */
  private async series(p: Period, query: Prisma.Sql) {
    const rows = await this.prisma.$queryRaw<Row[]>(query);
    const map = new Map(rows.map((r) => [r.m, num(r.v)]));
    return p.months.map((m) => map.get(m) ?? 0);
  }

  /** Expresión de mes para una columna timestamptz (en hora de Chile). */
  private tsMonth(col: string) {
    return Prisma.raw(`to_char(${col} AT TIME ZONE '${TZ}', 'YYYY-MM')`);
  }
  private tsRange(col: string, b: { from: string; toExcl: string }) {
    return Prisma.sql`${Prisma.raw(col)} >= (${b.from}::date)::timestamp AT TIME ZONE ${TZ}
      AND ${Prisma.raw(col)} < (${b.toExcl}::date)::timestamp AT TIME ZONE ${TZ}`;
  }

  // ───────────── Operación del laboratorio ─────────────

  async operations(dto: PeriodDto) {
    const p = this.period(dto);
    const b = this.bounds(p);
    const branch = dto.branchId
      ? Prisma.sql`AND s.branch_id = ${dto.branchId}::uuid`
      : Prisma.empty;
    const [samples, approved, reports] = await Promise.all([
      this.series(
        p,
        Prisma.sql`SELECT ${this.tsMonth('s.received_at')} AS m, count(*) AS v FROM samples s
          WHERE s.status <> 'ANULADA' AND ${this.tsRange('s.received_at', b)} ${branch} GROUP BY 1`,
      ),
      this.series(
        p,
        Prisma.sql`SELECT ${this.tsMonth('t.reviewed_at')} AS m, count(*) AS v FROM test_runs t
          JOIN samples s ON s.id = t.sample_id
          WHERE t.status = 'APROBADO' AND ${this.tsRange('t.reviewed_at', b)} ${branch} GROUP BY 1`,
      ),
      this.series(
        p,
        Prisma.sql`SELECT ${this.tsMonth('r.issued_at')} AS m, count(*) AS v FROM test_reports r
          WHERE r.issued_at IS NOT NULL AND ${this.tsRange('r.issued_at', b)}
          ${dto.branchId ? Prisma.sql`AND EXISTS (SELECT 1 FROM work_orders w WHERE w.id = r.work_order_id AND w.branch_id = ${dto.branchId}::uuid)` : Prisma.empty}
          GROUP BY 1`,
      ),
    ]);
    // Plazo de entrega: desde la recepción de la primera muestra hasta la emisión (rev. 0).
    const tat = await this.prisma.$queryRaw<{ days: number }[]>`
      SELECT EXTRACT(EPOCH FROM (r.issued_at - min(s.received_at))) / 86400.0 AS days
      FROM test_reports r
      JOIN test_report_runs rr ON rr.report_id = r.id
      JOIN test_runs t ON t.id = rr.test_run_id
      JOIN samples s ON s.id = t.sample_id
      WHERE r.revision = 0 AND r.issued_at IS NOT NULL AND ${this.tsRange('r.issued_at', b)} ${branch}
      GROUP BY r.id, r.issued_at`;
    const days = tat.map((x) => Number(x.days)).sort((a, c) => a - c);
    const backlog = await this.prisma.$queryRaw<{ status: string; v: bigint }[]>`
      SELECT t.status::text AS status, count(*) AS v FROM test_runs t JOIN samples s ON s.id = t.sample_id
      WHERE t.status IN ('PENDIENTE', 'EN_PROCESO', 'REGISTRADO', 'RECHAZADO') ${branch}
      GROUP BY 1`;
    const methods = await this.prisma.$queryRaw<{ code: string; name: string; v: bigint }[]>`
      SELECT m.code, m.name, count(*) AS v FROM test_runs t
      JOIN samples s ON s.id = t.sample_id
      JOIN test_method_versions mv ON mv.id = t.method_version_id
      JOIN test_methods m ON m.id = mv.method_id
      WHERE t.status = 'APROBADO' AND ${this.tsRange('t.reviewed_at', b)} ${branch}
      GROUP BY m.code, m.name ORDER BY count(*) DESC LIMIT 10`;
    return {
      period: p,
      monthly: p.months.map((m, i) => ({
        month: m,
        samples: samples[i]!,
        testsApproved: approved[i]!,
        reportsIssued: reports[i]!,
      })),
      totals: {
        samples: samples.reduce((a, c) => a + c, 0),
        testsApproved: approved.reduce((a, c) => a + c, 0),
        reportsIssued: reports.reduce((a, c) => a + c, 0),
      },
      turnaround: {
        reports: days.length,
        averageDays: days.length
          ? Math.round((days.reduce((a, c) => a + c, 0) / days.length) * 10) / 10
          : null,
        medianDays: percentile(days, 0.5),
        p90Days: percentile(days, 0.9),
      },
      backlog: Object.fromEntries(
        ['PENDIENTE', 'EN_PROCESO', 'REGISTRADO', 'RECHAZADO'].map((s) => [
          s,
          Number(backlog.find((x) => x.status === s)?.v ?? 0),
        ]),
      ),
      topMethods: methods.map((x) => ({ code: x.code, name: x.name, tests: Number(x.v) })),
    };
  }

  // ───────────── Comercial ─────────────

  async commercial(dto: PeriodDto) {
    const p = this.period(dto);
    const b = this.bounds(p);
    const currentTotal = Prisma.sql`(SELECT v.total FROM quotation_versions v
      WHERE v.quotation_id = q.id AND v.number = q.current_version)`;
    const [sent, approvedAmount] = await Promise.all([
      this.series(
        p,
        Prisma.sql`SELECT ${this.tsMonth('q.sent_at')} AS m, count(*) AS v FROM quotations q
          WHERE q.sent_at IS NOT NULL AND ${this.tsRange('q.sent_at', b)} GROUP BY 1`,
      ),
      this.series(
        p,
        Prisma.sql`SELECT ${this.tsMonth('q.decided_at')} AS m, sum(${currentTotal}) AS v FROM quotations q
          WHERE q.status IN ('APROBADA', 'CONVERTIDA') AND ${this.tsRange('q.decided_at', b)} GROUP BY 1`,
      ),
    ]);
    const decisions = await this.prisma.$queryRaw<
      { status: string; n: bigint; amount: Prisma.Decimal | null }[]
    >`
      SELECT q.status::text AS status, count(*) AS n, sum(${currentTotal}) AS amount FROM quotations q
      WHERE q.decided_at IS NOT NULL AND ${this.tsRange('q.decided_at', b)}
        AND q.status IN ('APROBADA', 'CONVERTIDA', 'RECHAZADA')
      GROUP BY 1`;
    const won = decisions
      .filter((d) => d.status !== 'RECHAZADA')
      .reduce((a, d) => ({ n: a.n + Number(d.n), amount: a.amount + num(d.amount) }), {
        n: 0,
        amount: 0,
      });
    const lost = Number(decisions.find((d) => d.status === 'RECHAZADA')?.n ?? 0);
    const clients = await this.prisma.$queryRaw<
      { id: string; legal_name: string; v: Prisma.Decimal; n: bigint }[]
    >`
      SELECT c.id, c.legal_name, sum(i.total) AS v, count(*) AS n FROM invoices i JOIN clients c ON c.id = i.client_id
      WHERE i.status NOT IN ('BORRADOR', 'ANULADA') AND i.issue_date >= ${b.from}::date AND i.issue_date < ${b.toExcl}::date
      GROUP BY c.id, c.legal_name ORDER BY sum(i.total) DESC LIMIT 10`;
    const requests = await this.prisma.$queryRaw<{ status: string; n: bigint }[]>`
      SELECT status::text AS status, count(*) AS n FROM service_requests
      WHERE ${this.tsRange('created_at', b)} GROUP BY 1`;
    return {
      period: p,
      monthly: p.months.map((m, i) => ({
        month: m,
        quotationsSent: sent[i]!,
        approvedAmount: approvedAmount[i]!,
      })),
      quotations: {
        sent: sent.reduce((a, c) => a + c, 0),
        approved: won.n,
        rejected: lost,
        approvedAmount: won.amount,
        /** Aprobadas / (aprobadas + rechazadas) entre las decididas en el período. */
        winRate: won.n + lost ? Math.round((won.n / (won.n + lost)) * 1000) / 10 : null,
      },
      topClients: clients.map((c) => ({
        id: c.id,
        legalName: c.legal_name,
        invoiced: num(c.v),
        documents: Number(c.n),
      })),
      requests: Object.fromEntries(requests.map((r) => [r.status, Number(r.n)])),
    };
  }

  // ───────────── Finanzas ─────────────

  async finances(dto: PeriodDto) {
    const p = this.period(dto);
    const b = this.bounds(p);
    const [invoiced, collected] = await Promise.all([
      this.series(
        p,
        Prisma.sql`SELECT to_char(i.issue_date, 'YYYY-MM') AS m, sum(i.total) AS v FROM invoices i
          WHERE i.status NOT IN ('BORRADOR', 'ANULADA') AND i.issue_date >= ${b.from}::date
            AND i.issue_date < ${b.toExcl}::date GROUP BY 1`,
      ),
      this.series(
        p,
        Prisma.sql`SELECT to_char(x.paid_at, 'YYYY-MM') AS m, sum(x.amount) AS v FROM payments x
          WHERE x.paid_at >= ${b.from}::date AND x.paid_at < ${b.toExcl}::date GROUP BY 1`,
      ),
    ]);
    const aging = await this.finance.receivables();
    return {
      period: p,
      monthly: p.months.map((m, i) => ({
        month: m,
        invoiced: invoiced[i]!,
        collected: collected[i]!,
      })),
      totals: {
        invoiced: invoiced.reduce((a, c) => a + c, 0),
        collected: collected.reduce((a, c) => a + c, 0),
      },
      receivables: {
        asOf: aging.asOf,
        buckets: Object.fromEntries(Object.entries(aging.totals).map(([k, v]) => [k, Number(v)])),
        topDebtors: aging.clients.slice(0, 10).map((c) => ({
          clientId: c.clientId,
          legalName: c.legalName,
          balance: Number(c.balance),
          documents: c.documents,
        })),
      },
    };
  }

  // ───────────── Calidad ─────────────

  async quality(dto: PeriodDto) {
    const p = this.period(dto);
    const b = this.bounds(p);
    const [opened, closed, complaints] = await Promise.all([
      this.series(
        p,
        Prisma.sql`SELECT to_char(detected_at, 'YYYY-MM') AS m, count(*) AS v FROM nonconformities
          WHERE status <> 'ANULADA' AND detected_at >= ${b.from}::date AND detected_at < ${b.toExcl}::date GROUP BY 1`,
      ),
      this.series(
        p,
        Prisma.sql`SELECT ${this.tsMonth('closed_at')} AS m, count(*) AS v FROM nonconformities
          WHERE status = 'CERRADA' AND ${this.tsRange('closed_at', b)} GROUP BY 1`,
      ),
      this.series(
        p,
        Prisma.sql`SELECT to_char(received_at, 'YYYY-MM') AS m, count(*) AS v FROM complaints
          WHERE received_at >= ${b.from}::date AND received_at < ${b.toExcl}::date GROUP BY 1`,
      ),
    ]);
    const bySource = await this.prisma.$queryRaw<{ source: string; n: bigint }[]>`
      SELECT source::text AS source, count(*) AS n FROM nonconformities
      WHERE status <> 'ANULADA' AND detected_at >= ${b.from}::date AND detected_at < ${b.toExcl}::date
      GROUP BY 1 ORDER BY 2 DESC`;
    // Acciones verificadas en el período: a tiempo = implementada a más tardar el día del plazo.
    const actions = await this.prisma.$queryRaw<
      { total: bigint; on_time: bigint; effective: bigint }[]
    >`
      SELECT count(*) AS total,
        count(*) FILTER (WHERE (implemented_at AT TIME ZONE ${TZ})::date <= due_date) AS on_time,
        count(*) FILTER (WHERE status = 'EFICAZ') AS effective
      FROM corrective_actions
      WHERE status IN ('EFICAZ', 'NO_EFICAZ') AND ${this.tsRange('verified_at', b)}`;
    const a = actions[0]!;
    const pct = (x: bigint, t: bigint) =>
      Number(t) ? Math.round((Number(x) / Number(t)) * 1000) / 10 : null;
    const closeDays = await this.prisma.$queryRaw<{ days: number }[]>`
      SELECT EXTRACT(EPOCH FROM (closed_at - (received_at::timestamp AT TIME ZONE ${TZ}))) / 86400.0 AS days
      FROM complaints WHERE status = 'CERRADA' AND ${this.tsRange('closed_at', b)}`;
    const cd = closeDays.map((x) => Number(x.days)).sort((x, y) => x - y);
    return {
      period: p,
      monthly: p.months.map((m, i) => ({
        month: m,
        ncOpened: opened[i]!,
        ncClosed: closed[i]!,
        complaints: complaints[i]!,
      })),
      totals: {
        ncOpened: opened.reduce((x, c) => x + c, 0),
        ncClosed: closed.reduce((x, c) => x + c, 0),
        complaints: complaints.reduce((x, c) => x + c, 0),
      },
      ncBySource: bySource.map((s) => ({ source: s.source, count: Number(s.n) })),
      correctiveActions: {
        verified: Number(a.total),
        onTimePct: pct(a.on_time, a.total),
        effectivePct: pct(a.effective, a.total),
      },
      complaintCloseDays: { closed: cd.length, medianDays: percentile(cd, 0.5) },
    };
  }

  // ───────────── Exportación ─────────────

  /** CSV (separador «;», decimales con coma, UTF-8 con BOM) de la serie mensual de un tablero. */
  async exportCsv(dataset: string, dto: PeriodDto) {
    const sets: Record<
      string,
      {
        title: string;
        cols: [string, string][];
        load: () => Promise<{ monthly: Record<string, unknown>[] }>;
      }
    > = {
      operacion: {
        title: 'operacion',
        cols: [
          ['month', 'Mes'],
          ['samples', 'Muestras recibidas'],
          ['testsApproved', 'Ensayos aprobados'],
          ['reportsIssued', 'Informes emitidos'],
        ],
        load: () => this.operations(dto),
      },
      comercial: {
        title: 'comercial',
        cols: [
          ['month', 'Mes'],
          ['quotationsSent', 'Cotizaciones enviadas'],
          ['approvedAmount', 'Monto aprobado (CLP)'],
        ],
        load: () => this.commercial(dto),
      },
      finanzas: {
        title: 'finanzas',
        cols: [
          ['month', 'Mes'],
          ['invoiced', 'Facturado (CLP)'],
          ['collected', 'Recaudado (CLP)'],
        ],
        load: () => this.finances(dto),
      },
      calidad: {
        title: 'calidad',
        cols: [
          ['month', 'Mes'],
          ['ncOpened', 'No conformidades detectadas'],
          ['ncClosed', 'No conformidades cerradas'],
          ['complaints', 'Quejas recibidas'],
        ],
        load: () => this.quality(dto),
      },
    };
    const set = sets[dataset];
    if (!set) throw new BusinessError('TABLERO_INVALIDO', 'Tablero no disponible para exportar');
    const data = await set.load();
    const cell = (v: unknown) => {
      const s = typeof v === 'number' ? String(v).replace('.', ',') : String(v ?? '');
      return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const month = (m: string) => `${m.slice(5, 7)}-${m.slice(0, 4)}`;
    const lines = [
      set.cols.map(([, h]) => h).join(';'),
      ...data.monthly.map((r) =>
        set.cols.map(([k]) => cell(k === 'month' ? month(String(r[k])) : r[k])).join(';'),
      ),
    ];
    const p = this.period(dto);
    return {
      filename: `atylab-${set.title}-${p.from}-a-${p.to}.csv`,
      buffer: Buffer.from(`\uFEFF${lines.join('\r\n')}\r\n`, 'utf8'),
    };
  }
}
