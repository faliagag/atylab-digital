'use client';
import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Ban, CheckCircle2, RotateCcw, Undo2, UserPlus } from 'lucide-react';
import { formatDateTime, formatDay, formatDecimal } from '@atylab/validation';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Checkbox, Skeleton } from '@/components/ui/misc';
import { FitnessBadge } from '@/features/equipment/fitness-badge';
import type { Fitness } from '@/features/equipment/types';
import { ReasonDialog } from '@/features/users/reason-dialog';
import { BackLink, Facts, MiniTable } from '@/features/common/detail';
import { StatusPill } from '@/features/commercial/status';
import type { Definition, TestRun } from '@/features/lab/types';

const EDITABLE = ['PENDIENTE', 'EN_PROCESO', 'RECHAZADO'];

export default function TestRunPage() {
  const { id } = useParams<{ id: string }>();
  const { can, me } = useAuth();
  const qc = useQueryClient();
  const [dialog, setDialog] = React.useState<
    'assign' | 'approve' | 'reject' | 'cancel' | 'correct' | null
  >(null);
  const { data: r } = useQuery({
    queryKey: ['test-runs', id],
    queryFn: () => api<TestRun>(`/test-runs/${id}`),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['test-runs'] });
  async function post(path: string, body: object, ok: string) {
    try {
      const res = await api<TestRun>(`/test-runs/${id}/${path}`, {
        method: 'POST',
        body: { ...body, version: r!.version },
      });
      toast.success(ok);
      setDialog(null);
      await refresh();
      return res;
    } catch (e) {
      toastError(e);
      throw e;
    }
  }
  if (!r) return <Skeleton className="h-64" />;
  const def = r.methodVersion.definition!;
  const canEnter = EDITABLE.includes(r.status) && can('resultados:editar');
  const canReview = r.status === 'REGISTRADO' && can('resultados:aprobar');
  const selfReview = r.performedBy?.id === me?.id;
  return (
    <RequirePermission code="ensayos:ver">
      <BackLink href="/ensayos">Ensayos</BackLink>
      <PageHeader
        title={`Ensayo ${r.code}`}
        description={`${r.methodVersion.method.code} · ${r.methodVersion.method.name} (versión ${r.methodVersion.number})`}
        actions={
          <>
            {EDITABLE.includes(r.status) && can('ensayos:editar') && (
              <Button variant="outline" onClick={() => setDialog('assign')}>
                <UserPlus /> Asignar
              </Button>
            )}
            {canReview && (
              <>
                <Button variant="outline" disabled={selfReview} onClick={() => setDialog('reject')}>
                  <Undo2 /> Devolver
                </Button>
                <Button
                  disabled={selfReview}
                  title={selfReview ? 'No puede revisar un ensayo que usted ejecutó' : undefined}
                  onClick={() => setDialog('approve')}
                >
                  <CheckCircle2 /> Aprobar
                </Button>
              </>
            )}
            {r.status === 'APROBADO' && !r.supersededBy && can('ensayos:editar', 'global') && (
              <Button variant="outline" onClick={() => setDialog('correct')}>
                <RotateCcw /> Registrar corrección
              </Button>
            )}
            {!['APROBADO', 'ANULADO'].includes(r.status) && can('ensayos:anular') && (
              <Button variant="ghost" onClick={() => setDialog('cancel')}>
                <Ban /> Anular
              </Button>
            )}
          </>
        }
      />
      <div className="grid gap-4">
        <Card>
          <CardContent className="pt-5">
            <Facts
              items={[
                [
                  'Estado',
                  <span key="s" className="inline-flex gap-1">
                    <StatusPill status={r.status} />
                    {r.supersededBy && (
                      <Link href={`/ensayos/${r.supersededBy.id}`}>
                        <Badge tone="warning">Corregido por {r.supersededBy.code}</Badge>
                      </Link>
                    )}
                  </span>,
                ],
                [
                  'Muestra',
                  <Link
                    key="m"
                    className="text-secondary hover:underline"
                    href={`/muestras/${r.sample.id}`}
                  >
                    {r.sample.code}
                  </Link>,
                ],
                [
                  'Identificación',
                  [r.sample.description, r.sample.clientReference].filter(Boolean).join(' · '),
                ],
                ['Cliente', r.sample.client.legalName],
                ['Referencia del método', r.methodVersion.method.normReference],
                ['Asignado a', r.assignedTo?.fullName],
                [
                  'Ejecutado por',
                  r.performedBy
                    ? `${r.performedBy.fullName}${r.recordedAt ? ` · ${formatDateTime(r.recordedAt)}` : ''}`
                    : null,
                ],
                [
                  'Revisado por',
                  r.reviewedBy
                    ? `${r.reviewedBy.fullName}${r.reviewedAt ? ` · ${formatDateTime(r.reviewedAt)}` : ''}`
                    : null,
                ],
                [
                  'Reemplaza a',
                  r.supersedes ? (
                    <Link
                      key="sp"
                      className="text-secondary hover:underline"
                      href={`/ensayos/${r.supersedes.id}`}
                    >
                      {r.supersedes.code}
                    </Link>
                  ) : null,
                ],
              ]}
            />
            {r.status === 'RECHAZADO' && r.reviewNote && (
              <p
                role="alert"
                className="mt-4 rounded-md border border-danger/30 bg-red-50 p-3 text-sm text-danger"
              >
                Devuelto por revisión: {r.reviewNote}
              </p>
            )}
          </CardContent>
        </Card>
        {canEnter ? (
          <DataEntry run={r} def={def} onSaved={refresh} />
        ) : (
          <ReadOnlyData run={r} def={def} />
        )}
        {r.results && r.results.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Resultados</CardTitle>
            </CardHeader>
            <CardContent>
              <MiniTable
                rows={r.results}
                empty="—"
                cols={[
                  [
                    'Resultado',
                    (x) => (
                      <span>
                        {x.label} {!x.reported && <Badge>intermedio</Badge>}
                      </span>
                    ),
                  ],
                  [
                    'Valor informado',
                    (x) => (
                      <strong className="tabular-nums">
                        {formatDecimal(x.value, x.decimals)} {x.unit}
                      </strong>
                    ),
                  ],
                  [
                    'Fórmula',
                    (x) => (
                      <code className="text-xs">
                        {r.trace?.find((t) => t.key === x.key)?.formula}
                      </code>
                    ),
                  ],
                  [
                    'Valor sin redondear',
                    (x) => (
                      <span className="text-xs tabular-nums text-muted">
                        {formatDecimal(r.trace?.find((t) => t.key === x.key)?.raw)}
                      </span>
                    ),
                  ],
                ]}
              />
              {r.reviewNote && r.status === 'APROBADO' && (
                <p className="mt-3 text-sm">
                  <span className="text-muted">Nota de revisión:</span> {r.reviewNote}
                </p>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {dialog === 'assign' && (
        <AssignDialog
          current={r.assignedTo?.id ?? ''}
          methodId={r.methodVersion.method.id}
          onClose={() => setDialog(null)}
          onConfirm={(assignedToId) => post('assign', { assignedToId }, 'Asignación actualizada')}
        />
      )}
      {dialog === 'approve' && (
        <ApproveDialog
          onClose={() => setDialog(null)}
          onConfirm={(note) => post('approve', { note }, 'Ensayo aprobado')}
        />
      )}
      <ReasonDialog
        open={dialog === 'reject'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Devolver ensayo"
        description="El ensayo vuelve al laboratorista con sus observaciones."
        confirmLabel="Devolver"
        onConfirm={async (reason) => {
          await post('reject', { reason }, 'Ensayo devuelto');
        }}
      />
      <ReasonDialog
        open={dialog === 'cancel'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Anular ensayo"
        description="El ensayo queda anulado con su motivo."
        confirmLabel="Anular"
        danger
        onConfirm={async (reason) => {
          await post('cancel', { reason }, 'Ensayo anulado');
        }}
      />
      <ReasonDialog
        open={dialog === 'correct'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Registrar corrección"
        description="El ensayo aprobado se conserva sin cambios y se crea uno nuevo que lo reemplaza, con los datos precargados y sujeto a nueva revisión."
        confirmLabel="Crear corrección"
        onConfirm={async (reason) => {
          const c = await post('correct', { reason }, 'Corrección creada');
          if (c) window.location.assign(`/ensayos/${c.id}`);
        }}
      />
    </RequirePermission>
  );
}

function DataEntry({
  run,
  def,
  onSaved,
}: {
  run: TestRun;
  def: Definition;
  onSaved: () => Promise<unknown>;
}) {
  const [vals, setVals] = React.useState<Record<string, string>>(run.inputs ?? {});
  const [conditions, setConditions] = React.useState(run.conditions ?? '');
  const [observations, setObservations] = React.useState(run.observations ?? '');
  const [preview, setPreview] = React.useState<{ results: Record<string, string> } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<'save' | 'submit' | 'preview' | null>(null);
  const [equipmentIds, setEquipmentIds] = React.useState<string[]>(() =>
    (run.equipmentUsed ?? []).map((x) => x.equipment.id),
  );
  React.useEffect(() => {
    setEquipmentIds((run.equipmentUsed ?? []).map((x) => x.equipment.id));
    setVals(run.inputs ?? {});
    setConditions(run.conditions ?? '');
    setObservations(run.observations ?? '');
  }, [run.id, run.version]);

  async function save(submit: boolean) {
    setBusy(submit ? 'submit' : 'save');
    setError(null);
    try {
      await api(`/test-runs/${run.id}/data`, {
        method: 'PUT',
        body: {
          inputs: vals,
          conditions: conditions.trim() || null,
          observations: observations.trim() || null,
          submit,
          equipmentIds,
          version: run.version,
        },
      });
      toast.success(submit ? 'Registrado para revisión' : 'Datos guardados');
      await onSaved();
    } catch (e) {
      if (
        e instanceof ApiError &&
        ['CALCULO_INVALIDO', 'DATO_INVALIDO', 'EQUIPO_NO_APTO', 'SIN_AUTORIZACION'].includes(
          e.code ?? '',
        )
      )
        setError(e.message);
      else toastError(e);
    } finally {
      setBusy(null);
    }
  }
  async function calc() {
    setBusy('preview');
    setError(null);
    try {
      setPreview(
        await api('/test-methods/preview', {
          method: 'POST',
          body: { definition: def, inputs: vals },
        }),
      );
    } catch (e) {
      setPreview(null);
      setError(e instanceof ApiError ? e.message : 'No se pudo calcular');
    } finally {
      setBusy(null);
    }
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Registro de datos</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {def.inputs.map((i) => (
            <Field
              key={i.key}
              label={`${i.label}${i.unit ? ` (${i.unit})` : ''}${i.required === false ? ' · opcional' : ''}`}
              htmlFor={`in-${i.key}`}
              hint={
                i.min || i.max ? `Rango admisible: ${i.min ?? '−∞'} a ${i.max ?? '∞'}` : undefined
              }
            >
              <Input
                id={`in-${i.key}`}
                inputMode="decimal"
                className="tabular-nums"
                value={vals[i.key] ?? ''}
                onChange={(e) => {
                  setVals({ ...vals, [i.key]: e.target.value.replace(',', '.') });
                  setPreview(null);
                }}
              />
            </Field>
          ))}
        </div>
        <EquipmentPicker value={equipmentIds} onChange={setEquipmentIds} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Condiciones (ambientales u operativas)" htmlFor="cond">
            <Textarea
              id="cond"
              value={conditions}
              onChange={(e) => setConditions(e.target.value)}
              maxLength={1000}
            />
          </Field>
          <Field label="Observaciones" htmlFor="obs">
            <Textarea
              id="obs"
              value={observations}
              onChange={(e) => setObservations(e.target.value)}
              maxLength={2000}
            />
          </Field>
        </div>
        {preview && (
          <div className="rounded-md border border-border bg-background p-3 text-sm">
            <p className="mb-1 text-xs text-muted">Vista previa del cálculo (no guardada)</p>
            {def.outputs
              .filter((o) => o.reported !== false)
              .map((o) => (
                <div key={o.key}>
                  {o.label}:{' '}
                  <strong className="tabular-nums">{formatDecimal(preview.results[o.key])}</strong>{' '}
                  {o.unit}
                </div>
              ))}
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" loading={busy === 'preview'} onClick={calc}>
            Calcular
          </Button>
          <Button variant="outline" loading={busy === 'save'} onClick={() => save(false)}>
            Guardar borrador
          </Button>
          <Button loading={busy === 'submit'} onClick={() => save(true)}>
            Registrar para revisión
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function ReadOnlyData({ run, def }: { run: TestRun; def: Definition }) {
  if (!run.inputs && !run.conditions && !run.observations && !run.equipmentUsed?.length)
    return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Datos registrados</CardTitle>
      </CardHeader>
      <CardContent>
        <Facts
          items={[
            ...def.inputs.map(
              (i) =>
                [
                  `${i.label}${i.unit ? ` (${i.unit})` : ''}`,
                  run.inputs?.[i.key] != null ? formatDecimal(run.inputs[i.key]) : null,
                ] as [string, React.ReactNode],
            ),
            ['Condiciones', run.conditions],
            [
              'Equipos usados',
              run.equipmentUsed?.length ? (
                <ul key="eq" className="space-y-0.5">
                  {run.equipmentUsed.map((x) => (
                    <li key={x.equipment.id}>
                      <Link
                        className="text-secondary hover:underline"
                        href={`/equipos/${x.equipment.id}`}
                      >
                        {x.equipment.code}
                      </Link>{' '}
                      {x.equipment.name}
                      {x.calibration && (
                        <span className="text-xs text-muted">
                          {' '}
                          · cert. {x.calibration.certificateNumber}, vigente al{' '}
                          {formatDay(x.calibrationDueAt)}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : null,
            ],
            [
              'Observaciones',
              <span key="o" className="whitespace-pre-line">
                {run.observations}
              </span>,
            ],
          ]}
        />
      </CardContent>
    </Card>
  );
}

function AssignDialog({
  current,
  methodId,
  onClose,
  onConfirm,
}: {
  current: string;
  methodId?: string;
  onClose: () => void;
  onConfirm: (id: string | null) => Promise<unknown>;
}) {
  const { data = [] } = useQuery({
    queryKey: ['test-runs', 'assignees', methodId],
    queryFn: () =>
      api<{ id: string; fullName: string; branches: string[]; authorized: boolean }[]>(
        '/test-runs/assignees',
        { query: { methodId } },
      ),
  });
  const chosen = data.find((u) => u.id === sel);
  const [sel, setSel] = React.useState(current);
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Asignar ensayo"
        description="Se listan las personas con permiso para registrar resultados. Si el laboratorio exige autorización por método, sólo pueden asignarse las autorizadas."
      >
        <Field label="Responsable" htmlFor="as-user">
          <NativeSelect id="as-user" value={sel} onChange={(e) => setSel(e.target.value)}>
            <option value="">Sin asignar</option>
            {data.map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName}
                {u.branches.length ? ` · ${u.branches.join(', ')}` : ''}
                {u.authorized ? ' · autorizado' : ' · sin autorización vigente'}
              </option>
            ))}
          </NativeSelect>
        </Field>
        {chosen && !chosen.authorized && (
          <p className="text-sm text-warning">
            {chosen.fullName} no tiene una autorización vigente para este método.
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            loading={busy}
            onClick={async () => {
              setBusy(true);
              await onConfirm(sel || null).catch(() => undefined);
              setBusy(false);
            }}
          >
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ApproveDialog({
  onClose,
  onConfirm,
}: {
  onClose: () => void;
  onConfirm: (note: string | null) => Promise<unknown>;
}) {
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Aprobar ensayo"
        description="Confirma que revisó datos, cálculo y condiciones. El ensayo aprobado no se puede modificar."
      >
        <Field label="Nota de revisión (opcional)" htmlFor="ap-n">
          <Textarea
            id="ap-n"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={1000}
          />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            loading={busy}
            onClick={async () => {
              setBusy(true);
              await onConfirm(note.trim() || null).catch(() => undefined);
              setBusy(false);
            }}
          >
            Aprobar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface EquipmentOption {
  id: string;
  code: string;
  name: string;
  category: string;
  fitness: Fitness;
}

/** Selección de equipos del ensayo. Al registrar para revisión todos deben estar aptos. */
function EquipmentPicker({
  value,
  onChange,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const { data = [], isLoading } = useQuery({
    queryKey: ['test-runs', 'equipment-options'],
    queryFn: () => api<EquipmentOption[]>('/test-runs/equipment-options'),
  });
  const [q, setQ] = React.useState('');
  const term = q.trim().toLowerCase();
  const shown = data.filter(
    (e) =>
      value.includes(e.id) ||
      !term ||
      `${e.code} ${e.name} ${e.category}`.toLowerCase().includes(term),
  );
  const toggle = (id: string) =>
    onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-sm font-medium">Equipos utilizados</p>
          <p className="text-xs text-muted">
            Al registrar para revisión cada equipo debe estar apto; se guarda su calibración
            vigente.
          </p>
        </div>
        <Input
          className="max-w-xs"
          placeholder="Buscar equipo"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Buscar equipo"
        />
      </div>
      {isLoading ? (
        <Skeleton className="h-16" />
      ) : !data.length ? (
        <p className="text-sm text-muted">No hay equipos registrados.</p>
      ) : (
        <div className="max-h-56 overflow-y-auto rounded-md border border-border">
          {shown.map((e) => (
            <label
              key={e.id}
              className="flex cursor-pointer items-center gap-3 border-b border-border/60 px-3 py-2 text-sm last:border-0 hover:bg-background"
            >
              <Checkbox
                checked={value.includes(e.id)}
                onCheckedChange={() => toggle(e.id)}
                aria-label={`Usar ${e.code}`}
              />
              <span className="font-mono text-xs">{e.code}</span>
              <span className="flex-1">
                {e.name} <span className="text-xs text-muted">· {e.category}</span>
                {!e.fitness.apto && (
                  <span className="block text-xs text-danger">{e.fitness.motivos.join(' · ')}</span>
                )}
              </span>
              <FitnessBadge fitness={e.fitness} />
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
