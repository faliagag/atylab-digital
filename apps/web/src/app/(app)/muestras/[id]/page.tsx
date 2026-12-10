'use client';
import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Ban, FlaskConical, MapPin, Trash } from 'lucide-react';
import { formatDateTime, formatDecimal } from '@atylab/validation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Checkbox, Skeleton } from '@/components/ui/misc';
import { ReasonDialog } from '@/features/users/reason-dialog';
import { BackLink, Facts, MiniTable } from '@/features/common/detail';
import { StatusPill } from '@/features/commercial/status';
import { useUsableMethods } from '@/features/lab/pickers';
import { CONDITION_LABEL, EVENT_LABEL, type Sample } from '@/features/lab/types';

export default function SampleDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const qc = useQueryClient();
  const [dialog, setDialog] = React.useState<'tests' | 'event' | 'discard' | 'cancel' | null>(null);
  const { data: s } = useQuery({
    queryKey: ['samples', id],
    queryFn: () => api<Sample>(`/samples/${id}`),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['samples'] });
  async function post(path: string, body: object, ok: string) {
    try {
      await api(`/samples/${id}/${path}`, {
        method: 'POST',
        body: { ...body, version: s!.version },
      });
      toast.success(ok);
      setDialog(null);
      await refresh();
    } catch (e) {
      toastError(e);
      throw e;
    }
  }
  if (!s) return <Skeleton className="h-64" />;
  const active = !['ANULADA', 'DESCARTADA'].includes(s.status);
  return (
    <RequirePermission code="muestras:ver">
      <BackLink href="/muestras">Muestras</BackLink>
      <PageHeader
        title={`Muestra ${s.code}`}
        description={`${s.description}${s.clientReference ? ` · ${s.clientReference}` : ''}`}
        actions={
          active && (
            <>
              {can('muestras:editar') && (
                <Button variant="outline" onClick={() => setDialog('event')}>
                  <MapPin /> Custodia
                </Button>
              )}
              {can('muestras:editar') && (
                <Button onClick={() => setDialog('tests')}>
                  <FlaskConical /> Agregar ensayos
                </Button>
              )}
              {can('muestras:anular') && s.status === 'ENSAYADA' && (
                <Button variant="outline" onClick={() => setDialog('discard')}>
                  <Trash /> Descartar
                </Button>
              )}
              {can('muestras:anular') && (
                <Button variant="ghost" onClick={() => setDialog('cancel')}>
                  <Ban /> Anular
                </Button>
              )}
            </>
          )
        }
      />
      <div className="grid gap-4">
        <Card>
          <CardContent className="pt-5">
            <Facts
              items={[
                ['Estado', <StatusPill key="s" status={s.status} />],
                [
                  'Cliente',
                  <Link
                    key="c"
                    className="text-secondary hover:underline"
                    href={`/clientes/${s.client.id}`}
                  >
                    {s.client.legalName}
                  </Link>,
                ],
                [
                  'Orden de trabajo',
                  <Link
                    key="w"
                    className="text-secondary hover:underline"
                    href={`/ordenes-trabajo/${s.workOrder.id}`}
                  >
                    {s.workOrder.folio}
                  </Link>,
                ],
                ['Obra', s.project ? `${s.project.code} · ${s.project.name}` : null],
                ['Tipo', `${s.sampleType.material ?? ''} · ${s.sampleType.name}`],
                ['Cantidad', `${Number(s.quantity).toLocaleString('es-CL')} ${s.unit}`],
                [
                  'Muestreo',
                  [
                    s.samplingDate ? formatDateTime(s.samplingDate) : null,
                    s.samplingLocation,
                    s.sampledBy && `por ${s.sampledBy}`,
                  ]
                    .filter(Boolean)
                    .join(' · '),
                ],
                [
                  'Recepción',
                  `${formatDateTime(s.receivedAt)} por ${s.receivedBy?.fullName ?? '—'}${s.deliveredBy ? ` · entregó ${s.deliveredBy}` : ''}`,
                ],
                [
                  'Condición',
                  <span key="cd">
                    {CONDITION_LABEL[s.condition]}
                    {s.conditionNotes ? ` · ${s.conditionNotes}` : ''}
                  </span>,
                ],
                ['Ubicación actual', s.storageLocation],
                ['Sucursal', s.branch?.name],
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Ensayos</CardTitle>
          </CardHeader>
          <CardContent>
            <MiniTable
              rows={s.testRuns ?? []}
              empty="Sin ensayos asignados."
              rowHref={(r) => `/ensayos/${r.id}`}
              cols={[
                ['Código', (r) => r.code],
                [
                  'Método',
                  (r) =>
                    `${r.methodVersion.method.code} · ${r.methodVersion.method.name} (v${r.methodVersion.number})`,
                ],
                ['Asignado', (r) => r.assignedTo?.fullName ?? '—'],
                [
                  'Resultados',
                  (r) =>
                    r.results
                      ?.filter((x) => x.reported)
                      .map(
                        (x) =>
                          `${x.label}: ${formatDecimal(x.value, x.decimals)}${x.unit ? ` ${x.unit}` : ''}`,
                      )
                      .join(' · ') || '—',
                ],
                [
                  'Estado',
                  (r) => (
                    <span className="inline-flex items-center gap-1">
                      <StatusPill status={r.status} />
                      {r.supersededBy && <Badge>Corregido por {r.supersededBy.code}</Badge>}
                    </span>
                  ),
                ],
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Cadena de custodia</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="relative ml-2 border-l border-border">
              {s.events?.map((e) => (
                <li key={e.id} className="mb-4 ml-4">
                  <span className="absolute -left-1.5 mt-1.5 size-3 rounded-full border-2 border-surface bg-secondary" />
                  <p className="text-sm font-medium">
                    {EVENT_LABEL[e.type] ?? e.type}
                    {e.location ? ` → ${e.location}` : ''}
                  </p>
                  <p className="text-xs text-muted">
                    {formatDateTime(e.occurredAt)} · {e.user?.fullName ?? 'Sistema'}
                  </p>
                  {e.notes && <p className="text-sm">{e.notes}</p>}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </div>

      <AddTestsDialog
        open={dialog === 'tests'}
        onClose={() => setDialog(null)}
        existing={(s.testRuns ?? [])
          .filter((r) => r.status !== 'ANULADO')
          .map((r) => r.methodVersion.method.id ?? '')}
        onConfirm={(methodIds) => post('tests', { methodIds }, 'Ensayos agregados')}
      />
      <EventDialog
        open={dialog === 'event'}
        onClose={() => setDialog(null)}
        onConfirm={(b) => post('events', b, 'Movimiento registrado')}
      />
      <ReasonDialog
        open={dialog === 'discard'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Descartar muestra"
        description="Fin de la custodia de una muestra ya ensayada (por ejemplo, vencido el plazo de retención)."
        confirmLabel="Descartar"
        danger
        onConfirm={async (reason) => {
          await post('discard', { reason }, 'Muestra descartada');
        }}
      />
      <ReasonDialog
        open={dialog === 'cancel'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Anular recepción"
        description="Sólo procede si no hay resultados aprobados. Los ensayos abiertos se anulan."
        confirmLabel="Anular"
        danger
        onConfirm={async (reason) => {
          await post('cancel', { reason }, 'Muestra anulada');
        }}
      />
    </RequirePermission>
  );
}

function AddTestsDialog({
  open,
  onClose,
  onConfirm,
  existing,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: (ids: string[]) => Promise<void>;
  existing: string[];
}) {
  const usable = useUsableMethods(open).data ?? [];
  const [sel, setSel] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => setSel([]), [open]);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Agregar ensayos"
        description="Se crean con la versión vigente de cada método."
      >
        <div className="grid max-h-72 gap-1.5 overflow-y-auto">
          {usable.map((m) => (
            <label key={m.id} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={sel.includes(m.id)}
                onCheckedChange={(c) =>
                  setSel(c === true ? [...sel, m.id] : sel.filter((x) => x !== m.id))
                }
                aria-label={m.name}
              />
              <span>
                <span className="font-mono text-xs">{m.code}</span> {m.name}{' '}
                {existing.includes(m.id) && <Badge>ya asignado</Badge>}
              </span>
            </label>
          ))}
          {usable.length === 0 && (
            <p className="text-sm text-muted">No hay métodos con versión vigente.</p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={!sel.length}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              await onConfirm(sel).catch(() => undefined);
              setBusy(false);
            }}
          >
            Agregar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EventDialog({
  open,
  onClose,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: (b: object) => Promise<void>;
}) {
  const [type, setType] = React.useState('TRASLADO');
  const [location, setLocation] = React.useState('');
  const [notes, setNotes] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    setType('TRASLADO');
    setLocation('');
    setNotes('');
  }, [open]);
  const valid = type === 'OBSERVACION' ? notes.trim().length > 0 : location.trim().length > 0;
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Registrar en la cadena de custodia"
        description="El registro es permanente y no se puede editar."
      >
        <div className="grid gap-4">
          <Field label="Tipo" htmlFor="ev-type">
            <NativeSelect id="ev-type" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="TRASLADO">Traslado</option>
              <option value="ALMACENAMIENTO">Almacenamiento</option>
              <option value="OBSERVACION">Observación</option>
            </NativeSelect>
          </Field>
          {type !== 'OBSERVACION' && (
            <Field label="Nueva ubicación" htmlFor="ev-loc">
              <Input
                id="ev-loc"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                maxLength={120}
              />
            </Field>
          )}
          <Field
            label={type === 'OBSERVACION' ? 'Observación' : 'Notas (opcional)'}
            htmlFor="ev-notes"
          >
            <Textarea
              id="ev-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={1000}
            />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={!valid}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              await onConfirm({
                type,
                location: location.trim() || null,
                notes: notes.trim() || null,
              }).catch(() => undefined);
              setBusy(false);
            }}
          >
            Registrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
