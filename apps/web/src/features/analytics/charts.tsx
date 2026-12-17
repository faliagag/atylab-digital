'use client';
import * as React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCLP } from '@atylab/validation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

/** Paleta categórica validada (orden fijo; la serie conserva su color aunque cambie el filtro). */
export const SERIES = ['#257de0', '#f47230', '#00b894'] as const;
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;
export const monthLong = (m: string) => `${m.slice(5, 7)}-${m.slice(0, 4)}`;

export type Fmt = 'count' | 'clp';
export const fmt = (v: number, f: Fmt) =>
  f === 'clp' ? formatCLP(Math.round(v)) : new Intl.NumberFormat('es-CL').format(v);
const short = (v: number, f: Fmt) =>
  f === 'clp'
    ? new Intl.NumberFormat('es-CL', { notation: 'compact', maximumFractionDigits: 1 }).format(v)
    : new Intl.NumberFormat('es-CL').format(v);

export function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold text-primary">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-muted">{hint}</div>}
    </div>
  );
}

/**
 * Barras mensuales de una o más series en la misma unidad (un solo eje). Incluye la tabla con
 * los mismos datos para quien no puede o no quiere leer el gráfico.
 */
export function MonthlyBars<T extends { month: string }>({
  title,
  data,
  series,
  format = 'count',
}: {
  title: string;
  data: T[];
  series: { key: keyof T & string; label: string }[];
  format?: Fmt;
}) {
  const [table, setTable] = React.useState(false);
  const rows = data.map((d) => ({ ...d, label: monthLabel(d.month) }));
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle>{title}</CardTitle>
        <button
          className="text-xs text-secondary hover:underline"
          onClick={() => setTable((t) => !t)}
        >
          {table ? 'Ver gráfico' : 'Ver tabla'}
        </button>
      </CardHeader>
      <CardContent>
        {table ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted">
                <tr className="border-b border-border">
                  <th className="py-2 pr-3">Mes</th>
                  {series.map((s) => (
                    <th key={s.key} className="py-2 pr-3 text-right">
                      {s.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.map((d) => (
                  <tr key={d.month} className="border-b border-border/60">
                    <td className="py-1.5 pr-3">{monthLong(d.month)}</td>
                    {series.map((s) => (
                      <td key={s.key} className="py-1.5 pr-3 text-right tabular-nums">
                        {fmt(Number(d[s.key]), format)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div
            className="h-64"
            role="img"
            aria-label={`${title}. Use «Ver tabla» para los valores.`}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={rows as Record<string, unknown>[]}
                margin={{ left: 4, right: 4, top: 8 }}
                barGap={2}
                barCategoryGap="20%"
              >
                <CartesianGrid vertical={false} stroke="#e5e7eb" />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={{ stroke: '#cbd5e1' }}
                />
                <YAxis
                  allowDecimals={false}
                  width={format === 'clp' ? 56 : 36}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v: number) => short(v, format)}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(100,116,139,0.08)' }}
                  formatter={(v, name) => [fmt(Number(v), format), String(name)]}
                  labelFormatter={(_, p) => (p?.[0] ? monthLong(String(p[0].payload.month)) : '')}
                />
                {series.length > 1 && (
                  <Legend
                    iconType="square"
                    wrapperStyle={{ fontSize: 12 }}
                    formatter={(v) => <span style={{ color: '#334155' }}>{String(v)}</span>}
                  />
                )}
                {series.map((s, i) => (
                  <Bar
                    key={s.key}
                    dataKey={s.key as string}
                    name={s.label}
                    fill={SERIES[i]}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                    stroke="#ffffff"
                    strokeWidth={1}
                    isAnimationActive={false}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
