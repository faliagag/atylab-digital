'use client';
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, type Paginated } from '@/lib/api';
import { toastError } from '@/lib/errors';
import { NativeSelect } from '@/components/ui/input';

export type Person = { id: string; fullName: string };

export const NC_SOURCE: Record<string, string> = {
  TRABAJO_NO_CONFORME: 'Trabajo no conforme',
  QUEJA: 'Queja',
  AUDITORIA_INTERNA: 'Auditoría interna',
  AUDITORIA_EXTERNA: 'Auditoría externa',
  CONTROL_CALIDAD: 'Control de calidad',
  OTRO: 'Otro',
};
export const RISK_CATEGORY: Record<string, string> = {
  IMPARCIALIDAD: 'Imparcialidad',
  CONFIDENCIALIDAD: 'Confidencialidad',
  TECNICO: 'Técnico',
  OPERACIONAL: 'Operacional',
  LEGAL: 'Legal',
  OTRO: 'Otro',
};
export const FINDING_TYPE: Record<string, string> = {
  NO_CONFORMIDAD: 'No conformidad',
  OBSERVACION: 'Observación',
  OPORTUNIDAD_MEJORA: 'Oportunidad de mejora',
};
export const OUTCOME: Record<string, string> = {
  PROCEDENTE: 'Procedente',
  NO_PROCEDENTE: 'No procedente',
};

/** Fecha de hoy en Chile (AAAA-MM-DD) para valores por defecto de formularios. */
export const todayIso = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());

export function usePeople() {
  return useQuery({
    queryKey: ['quality', 'people'],
    queryFn: () => api<Person[]>('/nonconformities/people'),
    staleTime: 60_000,
  }).data;
}

export function PersonSelect({
  id,
  value,
  onChange,
  empty = 'Seleccione…',
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  empty?: string;
}) {
  const people = usePeople();
  return (
    <NativeSelect id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{empty}</option>
      {people?.map((p) => (
        <option key={p.id} value={p.id}>
          {p.fullName}
        </option>
      ))}
    </NativeSelect>
  );
}

/**
 * Nivel (probabilidad × impacto, 1 a 25). El color sólo indica la magnitud relativa: los
 * criterios de aceptación del riesgo los define el laboratorio en su procedimiento.
 */
export function ScoreBadge({ score }: { score: number | null }) {
  if (score === null) return <span className="text-muted">—</span>;
  return (
    <span
      className="inline-flex min-w-8 justify-center rounded px-1.5 py-0.5 text-xs font-semibold"
      style={{ background: `rgba(220, 38, 38, ${(0.08 + (score / 25) * 0.5).toFixed(2)})` }}
      title={`Nivel ${score} de 25`}
    >
      {score}
    </span>
  );
}

/** Formulario simple controlado: devuelve los valores y un setter por campo. */
export function useForm<T extends Record<string, unknown>>(initial: T) {
  const [v, setV] = React.useState<T>(initial);
  const set =
    <K extends keyof T>(k: K) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setV((x) => ({ ...x, [k]: e.target.value }));
  return { v, setV, set };
}

/** Envía una acción al API, muestra el resultado e invalida las consultas de calidad. */
export function useSend() {
  const qc = useQueryClient();
  return React.useCallback(
    async (path: string, body: object, ok: string, method: 'POST' | 'PATCH' = 'POST') => {
      try {
        const r = await api<unknown>(path, { method, body });
        toast.success(ok);
        await qc.invalidateQueries({
          predicate: (q) => String(q.queryKey[0]).startsWith('quality'),
        });
        return r ?? true;
      } catch (e) {
        toastError(e);
        return null;
      }
    },
    [qc],
  );
}

type ReportRef = { id: string; code: string; revision: number; title: string };

/** Informes emitidos (para vincular quejas y no conformidades). */
export function useIssuedReports() {
  return useQuery({
    queryKey: ['quality', 'reports-picker'],
    queryFn: () =>
      api<Paginated<ReportRef>>('/reports', {
        query: { status: 'EMITIDO', pageSize: 100, sort: 'createdAt:desc' },
      }),
    select: (r) => r.data,
  }).data;
}

export function ReportMultiSelect({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string[];
  onChange: (v: string[]) => void;
}) {
  const reports = useIssuedReports();
  return (
    <select
      id={id}
      multiple
      className="h-28 w-full rounded-md border border-border bg-surface px-2 py-1 text-sm"
      value={value}
      onChange={(e) => onChange([...e.target.selectedOptions].map((o) => o.value))}
    >
      {reports?.map((r) => (
        <option key={r.id} value={r.id}>
          {r.code} rev. {r.revision} · {r.title}
        </option>
      ))}
    </select>
  );
}

/** Bloque de texto largo con saltos de línea. */
export function LongText({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <div className="text-xs text-muted">{label}</div>
      <p className="mt-0.5 whitespace-pre-wrap text-sm">{value || '—'}</p>
    </div>
  );
}
