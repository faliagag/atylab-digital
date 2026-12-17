'use client';
import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { formatDay } from '@atylab/validation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { MiniTable } from '@/features/common/detail';
import { StatusPill } from '@/features/commercial/status';
import {
  PersonSelect,
  RISK_CATEGORY,
  ScoreBadge,
  useForm,
  useSend,
} from '@/features/quality/common';
import type { Risk } from '@/features/quality/types';

export default function RisksPage() {
  const { can } = useAuth();
  const [kind, setKind] = React.useState('');
  const [category, setCategory] = React.useState('');
  const [status, setStatus] = React.useState('');
  const [editing, setEditing] = React.useState<Risk | 'new' | null>(null);
  const risks = useQuery({
    queryKey: ['quality-risks', { kind, category, status }],
    queryFn: () =>
      api<Risk[]>('/quality/risks', {
        query: {
          kind: kind || undefined,
          category: category || undefined,
          status: status || undefined,
        },
      }),
  });
  return (
    <RequirePermission code="riesgos:ver">
      <PageHeader
        title="Riesgos y oportunidades"
        description="Matriz de riesgos y oportunidades del laboratorio, incluidos los de imparcialidad (§4.1) y confidencialidad (§8.5)."
        actions={
          can('riesgos:crear') && (
            <Button onClick={() => setEditing('new')}>
              <Plus /> Nuevo registro
            </Button>
          )
        }
      />
      <div className="mb-4 grid gap-2 sm:grid-cols-[180px_200px_180px]">
        <NativeSelect value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Tipo">
          <option value="">Riesgos y oportunidades</option>
          <option value="RIESGO">Sólo riesgos</option>
          <option value="OPORTUNIDAD">Sólo oportunidades</option>
        </NativeSelect>
        <NativeSelect
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Categoría"
        >
          <option value="">Todas las categorías</option>
          {Object.entries(RISK_CATEGORY).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Estado"
        >
          <option value="">Todos los estados</option>
          <option value="ABIERTO">Abierto</option>
          <option value="EN_TRATAMIENTO">En tratamiento</option>
          <option value="CERRADO">Cerrado</option>
        </NativeSelect>
      </div>
      <Card>
        <CardContent className="pt-5">
          {risks.isLoading ? (
            <Skeleton className="h-32" />
          ) : (
            <MiniTable
              rows={risks.data ?? []}
              empty="Sin registros. Identifique los riesgos y oportunidades del laboratorio."
              cols={[
                ['Folio', (r) => <span className="font-mono text-xs">{r.code}</span>],
                [
                  'Descripción',
                  (r) => (
                    <div>
                      <div className="font-medium">
                        {r.title}{' '}
                        {r.kind === 'OPORTUNIDAD' && <Badge tone="info">Oportunidad</Badge>}
                      </div>
                      <div className="text-xs text-muted">{RISK_CATEGORY[r.category]}</div>
                    </div>
                  ),
                ],
                [
                  'P × I',
                  (r) => (
                    <span className="flex items-center gap-1 text-xs">
                      {r.likelihood} × {r.impact} = <ScoreBadge score={r.score} />
                    </span>
                  ),
                ],
                ['Residual', (r) => <ScoreBadge score={r.residualScore} />],
                ['Dueño', (r) => r.owner?.fullName ?? '—'],
                [
                  'Revisión',
                  (r) => (
                    <span className="flex items-center gap-1">
                      {formatDay(r.reviewDate) || '—'}
                      {r.reviewOverdue && <Badge tone="danger">Vencida</Badge>}
                    </span>
                  ),
                ],
                ['Estado', (r) => <StatusPill status={r.status} />],
                [
                  '',
                  (r) =>
                    can('riesgos:editar') && (
                      <Button size="sm" variant="ghost" onClick={() => setEditing(r)}>
                        Editar
                      </Button>
                    ),
                ],
              ]}
            />
          )}
        </CardContent>
      </Card>
      <p className="mt-3 text-xs text-muted">
        Nivel = probabilidad × impacto (escala 1 a 5, máximo 25). El color sólo indica la magnitud
        relativa; los criterios de aceptación los define el procedimiento del laboratorio.
      </p>
      {editing && (
        <RiskDialog risk={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      )}
    </RequirePermission>
  );
}

const SCALE = ['1', '2', '3', '4', '5'];

function RiskDialog({ risk, onClose }: { risk: Risk | null; onClose: () => void }) {
  const send = useSend();
  const { v, set } = useForm({
    kind: risk?.kind ?? 'RIESGO',
    category: risk?.category ?? 'IMPARCIALIDAD',
    title: risk?.title ?? '',
    description: risk?.description ?? '',
    likelihood: String(risk?.likelihood ?? 3),
    impact: String(risk?.impact ?? 3),
    treatment: risk?.treatment ?? '',
    residualLikelihood: risk?.residualLikelihood ? String(risk.residualLikelihood) : '',
    residualImpact: risk?.residualImpact ? String(risk.residualImpact) : '',
    ownerId: risk?.owner?.id ?? '',
    reviewDate: risk?.reviewDate?.slice(0, 10) ?? '',
    status: risk?.status ?? 'ABIERTO',
  });
  const [ownerId, setOwner] = React.useState(v.ownerId);
  const [busy, setBusy] = React.useState(false);
  const num = (s: string) => (s ? Number(s) : null);
  async function submit() {
    setBusy(true);
    const body = {
      ...v,
      likelihood: Number(v.likelihood),
      impact: Number(v.impact),
      residualLikelihood: num(v.residualLikelihood),
      residualImpact: num(v.residualImpact),
      ownerId: ownerId || null,
      reviewDate: v.reviewDate || null,
    };
    const ok = risk
      ? await send(
          `/quality/risks/${risk.id}`,
          { ...body, version: risk.version },
          'Registro actualizado',
          'PATCH',
        )
      : await send('/quality/risks', body, 'Registro creado');
    setBusy(false);
    if (ok) onClose();
  }
  const scale = (id: string, value: string, onChange: ReturnType<typeof set>, empty?: boolean) => (
    <NativeSelect id={id} value={value} onChange={onChange}>
      {empty && <option value="">—</option>}
      {SCALE.map((n) => (
        <option key={n} value={n}>
          {n}
        </option>
      ))}
    </NativeSelect>
  );
  const valid = v.title.trim().length >= 5 && v.description.trim().length >= 10;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide title={risk ? `Editar ${risk.code}` : 'Nuevo riesgo u oportunidad'}>
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Tipo" htmlFor="r-kind">
            <NativeSelect id="r-kind" value={v.kind} onChange={set('kind')}>
              <option value="RIESGO">Riesgo</option>
              <option value="OPORTUNIDAD">Oportunidad</option>
            </NativeSelect>
          </Field>
          <Field label="Categoría" htmlFor="r-cat">
            <NativeSelect id="r-cat" value={v.category} onChange={set('category')}>
              {Object.entries(RISK_CATEGORY).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Título" htmlFor="r-title">
              <Input id="r-title" value={v.title} onChange={set('title')} />
            </Field>
          </div>
          <div className="sm:col-span-4">
            <Field label="Descripción" htmlFor="r-desc" hint="Fuente, causa y consecuencia">
              <Textarea id="r-desc" value={v.description} onChange={set('description')} />
            </Field>
          </div>
          <Field label="Probabilidad (1-5)" htmlFor="r-lik">
            {scale('r-lik', v.likelihood, set('likelihood'))}
          </Field>
          <Field label="Impacto (1-5)" htmlFor="r-imp">
            {scale('r-imp', v.impact, set('impact'))}
          </Field>
          <Field label="Probabilidad residual" htmlFor="r-rlik">
            {scale('r-rlik', v.residualLikelihood, set('residualLikelihood'), true)}
          </Field>
          <Field label="Impacto residual" htmlFor="r-rimp">
            {scale('r-rimp', v.residualImpact, set('residualImpact'), true)}
          </Field>
          <div className="sm:col-span-4">
            <Field label="Tratamiento" htmlFor="r-treat" hint="Controles y acciones planificadas">
              <Textarea id="r-treat" value={v.treatment} onChange={set('treatment')} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Dueño del riesgo" htmlFor="r-owner">
              <PersonSelect id="r-owner" value={ownerId} onChange={setOwner} empty="Sin asignar" />
            </Field>
          </div>
          <Field label="Próxima revisión" htmlFor="r-rev">
            <Input id="r-rev" type="date" value={v.reviewDate} onChange={set('reviewDate')} />
          </Field>
          <Field label="Estado" htmlFor="r-status">
            <NativeSelect id="r-status" value={v.status} onChange={set('status')}>
              <option value="ABIERTO">Abierto</option>
              <option value="EN_TRATAMIENTO">En tratamiento</option>
              <option value="CERRADO">Cerrado</option>
            </NativeSelect>
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button loading={busy} disabled={!valid} onClick={submit}>
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
