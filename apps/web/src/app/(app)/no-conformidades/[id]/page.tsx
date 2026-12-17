'use client';
import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Ban, CheckCircle2, Plus, Stethoscope } from 'lucide-react';
import { formatDateTime, formatDay } from '@atylab/validation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, NativeSelect, Textarea } from '@/components/ui/input';
import { Checkbox, Skeleton } from '@/components/ui/misc';
import { BackLink, Facts, MiniTable } from '@/features/common/detail';
import { StatusPill } from '@/features/commercial/status';
import { ReasonDialog } from '@/features/users/reason-dialog';
import { ActionButtons, NewActionDialog } from '@/features/quality/action-buttons';
import {
  LongText,
  NC_SOURCE,
  ReportMultiSelect,
  useForm,
  useSend,
} from '@/features/quality/common';
import type { NcDetail } from '@/features/quality/types';

type DialogKind = 'treat' | 'close' | 'cancel' | 'action' | null;

export default function NonconformityDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { can, me } = useAuth();
  const send = useSend();
  const [dialog, setDialog] = React.useState<DialogKind>(null);
  const { data: nc } = useQuery({
    queryKey: ['quality-nc', id],
    queryFn: () => api<NcDetail>(`/nonconformities/${id}`),
  });
  if (!nc) return <Skeleton className="h-64" />;
  const open = !['CERRADA', 'ANULADA'].includes(nc.status);
  const sameAuthor = nc.createdBy?.id === me?.id;
  const actions = nc.actions.filter((a) => a.status !== 'ANULADA');
  const pendingClose = [
    !nc.impact && 'Falta la evaluación del impacto.',
    nc.requiresCorrectiveAction === null && 'Falta decidir si requiere acción correctiva.',
    nc.requiresCorrectiveAction && !nc.rootCause && 'Falta el análisis de causa raíz.',
    actions.some((a) => ['PENDIENTE', 'IMPLEMENTADA'].includes(a.status)) &&
      'Hay acciones sin implementar o sin verificar su eficacia.',
    nc.requiresCorrectiveAction &&
      !actions.some((a) => a.status === 'EFICAZ') &&
      'Falta al menos una acción correctiva verificada como eficaz.',
  ].filter(Boolean) as string[];
  return (
    <RequirePermission code="no_conformidades:ver">
      <BackLink href="/no-conformidades">No conformidades</BackLink>
      <PageHeader
        title={nc.title}
        description={`${nc.code} · ${NC_SOURCE[nc.source]}`}
        actions={
          open && (
            <>
              {can('no_conformidades:anular') && (
                <Button variant="outline" onClick={() => setDialog('cancel')}>
                  <Ban /> Anular
                </Button>
              )}
              {can('acciones_correctivas:crear') && (
                <Button variant="outline" onClick={() => setDialog('action')}>
                  <Plus /> Acción correctiva
                </Button>
              )}
              {can('no_conformidades:editar') && (
                <Button variant="outline" onClick={() => setDialog('treat')}>
                  <Stethoscope /> Tratamiento
                </Button>
              )}
              {can('no_conformidades:aprobar') && (
                <Button
                  onClick={() => setDialog('close')}
                  disabled={sameAuthor || pendingClose.length > 0}
                  title={
                    sameAuthor
                      ? 'La cierra una persona distinta de quien la registró'
                      : pendingClose.join(' ') || undefined
                  }
                >
                  <CheckCircle2 /> Cerrar
                </Button>
              )}
            </>
          )
        }
      />
      <div className="grid gap-4">
        {open && pendingClose.length > 0 && (
          <Card className="border-warning/40">
            <CardContent className="pt-5 text-sm">
              <p className="font-medium">Antes de cerrar:</p>
              <ul className="mt-1 list-inside list-disc text-muted">
                {pendingClose.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}
        <Card>
          <CardContent className="grid gap-4 pt-5">
            <Facts
              items={[
                ['Estado', <StatusPill key="s" status={nc.status} />],
                ['Origen', NC_SOURCE[nc.source]],
                ['Área / proceso', nc.area],
                ['Detectada', formatDay(nc.detectedAt)],
                ['Registró', `${nc.createdBy?.fullName ?? '—'} · ${formatDateTime(nc.createdAt)}`],
                ['Trabajo detenido', nc.workSuspended ? <Badge tone="danger">Sí</Badge> : 'No'],
                [
                  'Proviene de',
                  nc.complaint ? (
                    <Link className="text-secondary hover:underline" href="/calidad?tab=quejas">
                      Queja {nc.complaint.code}
                    </Link>
                  ) : nc.finding ? (
                    <Link
                      className="text-secondary hover:underline"
                      href={`/auditorias/${nc.finding.audit.id}`}
                    >
                      Hallazgo {nc.finding.number} de {nc.finding.audit.code}
                    </Link>
                  ) : null,
                ],
                [
                  'Cierre',
                  nc.closedAt && `${nc.closedBy?.fullName ?? '—'} · ${formatDateTime(nc.closedAt)}`,
                ],
                ['Motivo de anulación', nc.cancelReason],
              ]}
            />
            <LongText label="Descripción" value={nc.description} />
            {nc.closeNote && <LongText label="Nota de cierre" value={nc.closeNote} />}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Tratamiento</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <LongText label="Contención inmediata" value={nc.containment} />
            <LongText
              label="Evaluación del impacto (incluye resultados ya entregados)"
              value={nc.impact}
            />
            <LongText label="Análisis de causa raíz" value={nc.rootCause} />
            <div className="text-sm">
              <span className="text-xs text-muted">¿Requiere acción correctiva? </span>
              {nc.requiresCorrectiveAction === null
                ? 'Sin decidir'
                : nc.requiresCorrectiveAction
                  ? 'Sí'
                  : 'No'}
            </div>
            <div>
              <div className="mb-1 text-xs text-muted">Informes afectados</div>
              <MiniTable
                rows={nc.reports.map((r) => r.report)}
                empty="Sin informes vinculados."
                rowHref={(r) => `/informes/${r.id}`}
                cols={[
                  ['Informe', (r) => `${r.code} rev. ${r.revision}`],
                  ['Título', (r) => r.title],
                  ['Estado', (r) => <StatusPill status={r.status} />],
                ]}
              />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Acciones correctivas</CardTitle>
          </CardHeader>
          <CardContent>
            <MiniTable
              rows={nc.actions}
              empty="Sin acciones correctivas."
              cols={[
                ['Folio', (a) => <span className="font-mono text-xs">{a.code}</span>],
                ['Acción', (a) => <span className="whitespace-pre-wrap">{a.description}</span>],
                ['Responsable', (a) => a.responsible.fullName],
                ['Plazo', (a) => formatDay(a.dueDate)],
                ['Estado', (a) => <StatusPill status={a.status} />],
                [
                  'Seguimiento',
                  (a) => (
                    <span className="text-xs text-muted">
                      {a.implementationNote && (
                        <>
                          Implementada {formatDateTime(a.implementedAt)}: {a.implementationNote}
                          <br />
                        </>
                      )}
                      {a.verificationNote && (
                        <>
                          Verificó {a.verifiedBy?.fullName} {formatDateTime(a.verifiedAt)}:{' '}
                          {a.verificationNote}
                        </>
                      )}
                      {a.cancelReason && `Anulada: ${a.cancelReason}`}
                    </span>
                  ),
                ],
                ['', (a) => <ActionButtons a={a} />],
              ]}
            />
          </CardContent>
        </Card>
      </div>
      {dialog === 'treat' && <TreatDialog nc={nc} onClose={() => setDialog(null)} />}
      <NewActionDialog
        ncId={nc.id}
        open={dialog === 'action'}
        onOpenChange={(o) => setDialog(o ? 'action' : null)}
      />
      <CloseDialog
        open={dialog === 'close'}
        onClose={() => setDialog(null)}
        onConfirm={async (closeNote) => {
          if (
            await send(
              `/nonconformities/${nc.id}/close`,
              { version: nc.version, closeNote },
              `${nc.code} cerrada`,
            )
          )
            setDialog(null);
        }}
      />
      <ReasonDialog
        open={dialog === 'cancel'}
        onOpenChange={(o) => !o && setDialog(null)}
        title={`Anular ${nc.code}`}
        description="Use la anulación sólo para registros erróneos o duplicados. Las acciones abiertas también se anulan."
        confirmLabel="Anular"
        danger
        onConfirm={async (reason) => {
          if (
            await send(
              `/nonconformities/${nc.id}/cancel`,
              { version: nc.version, reason },
              `${nc.code} anulada`,
            )
          )
            setDialog(null);
        }}
      />
    </RequirePermission>
  );
}

function TreatDialog({ nc, onClose }: { nc: NcDetail; onClose: () => void }) {
  const send = useSend();
  const { v, set } = useForm({
    containment: nc.containment ?? '',
    impact: nc.impact ?? '',
    rootCause: nc.rootCause ?? '',
    requires:
      nc.requiresCorrectiveAction === null ? '' : nc.requiresCorrectiveAction ? 'true' : 'false',
  });
  const [workSuspended, setSuspended] = React.useState(nc.workSuspended);
  const [reportIds, setReports] = React.useState(nc.reports.map((r) => r.report.id));
  const [busy, setBusy] = React.useState(false);
  async function submit() {
    setBusy(true);
    const ok = await send(
      `/nonconformities/${nc.id}/treatment`,
      {
        version: nc.version,
        containment: v.containment,
        impact: v.impact,
        rootCause: v.rootCause,
        workSuspended,
        reportIds,
        ...(v.requires ? { requiresCorrectiveAction: v.requires === 'true' } : {}),
      },
      'Tratamiento guardado',
      'PATCH',
    );
    setBusy(false);
    if (ok) onClose();
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide title={`Tratamiento de ${nc.code}`}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Contención inmediata" htmlFor="t-cont">
              <Textarea id="t-cont" value={v.containment} onChange={set('containment')} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field
              label="Evaluación del impacto"
              htmlFor="t-imp"
              hint="Significancia del trabajo no conforme, incluido el análisis de resultados ya entregados (§7.10.1)"
            >
              <Textarea id="t-imp" value={v.impact} onChange={set('impact')} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Análisis de causa raíz" htmlFor="t-root">
              <Textarea id="t-root" value={v.rootCause} onChange={set('rootCause')} />
            </Field>
          </div>
          <Field label="¿Requiere acción correctiva?" htmlFor="t-req">
            <NativeSelect id="t-req" value={v.requires} onChange={set('requires')}>
              <option value="">Sin decidir</option>
              <option value="true">Sí</option>
              <option value="false">No</option>
            </NativeSelect>
          </Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <Checkbox checked={workSuspended} onCheckedChange={(c) => setSuspended(c === true)} />
            Se detuvo el trabajo o se retuvieron informes
          </label>
          <div className="sm:col-span-2">
            <Field
              label="Informes afectados"
              htmlFor="t-reports"
              hint="Mantenga Ctrl (o Cmd) para elegir varios."
            >
              <ReportMultiSelect id="t-reports" value={reportIds} onChange={setReports} />
            </Field>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button loading={busy} onClick={submit}>
            Guardar tratamiento
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CloseDialog({
  open,
  onClose,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: (note: string) => Promise<void>;
}) {
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (open) setNote('');
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Cerrar no conformidad"
        description="El cierre queda registrado con su nombre y no se puede revertir."
      >
        <Field label="Nota de cierre" htmlFor="nc-close" hint="Mínimo 5 caracteres">
          <Textarea id="nc-close" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            loading={busy}
            disabled={note.trim().length < 5}
            onClick={async () => {
              setBusy(true);
              await onConfirm(note);
              setBusy(false);
            }}
          >
            Cerrar no conformidad
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
