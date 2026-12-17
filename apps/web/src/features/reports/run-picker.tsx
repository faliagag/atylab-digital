'use client';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Checkbox, Skeleton } from '@/components/ui/misc';
import type { Candidate } from './types';

/** Selección de ensayos aprobados y vigentes de una OT. */
export function RunPicker({
  workOrderId,
  value,
  onChange,
}: {
  workOrderId: string;
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const { data, isLoading } = useQuery({
    queryKey: ['reports', 'candidates', workOrderId],
    queryFn: () => api<Candidate[]>('/reports/candidates', { query: { workOrderId } }),
    enabled: !!workOrderId,
  });
  if (!workOrderId) return <p className="text-sm text-muted">Seleccione la orden de trabajo.</p>;
  if (isLoading) return <Skeleton className="h-24" />;
  if (!data?.length)
    return <p className="text-sm text-muted">La OT no tiene ensayos aprobados vigentes.</p>;
  const toggle = (id: string) =>
    onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <div className="max-h-64 overflow-y-auto rounded-md border border-border">
      {data.map((c) => (
        <label
          key={c.id}
          className="flex cursor-pointer items-center gap-3 border-b border-border/60 px-3 py-2 text-sm last:border-0 hover:bg-background"
        >
          <Checkbox
            checked={value.includes(c.id)}
            onCheckedChange={() => toggle(c.id)}
            aria-label={`Incluir ${c.code}`}
          />
          <span className="flex-1">
            <span className="font-medium">{c.sample.code}</span>{' '}
            <span className="text-muted">
              {[c.sample.description, c.sample.clientReference].filter(Boolean).join(' · ')}
            </span>
            <span className="block text-xs">
              {c.code} · {c.method.code} {c.method.name}
            </span>
          </span>
          {c.reportedIn.length > 0 && <Badge tone="info">En {c.reportedIn.join(', ')}</Badge>}
        </label>
      ))}
    </div>
  );
}
